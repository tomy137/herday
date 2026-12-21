# SPDX-License-Identifier: AGPL-3.0-or-later
"""Calendar routes: the public living iCal feed and its authenticated management."""

import hashlib
import secrets
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import settings
from app.core.deps import get_active_member, get_active_user
from app.database import get_session
from app.models.cycle import Cycle
from app.models.event import Event
from app.models.space import Space
from app.models.user import User
from app.schemas.calendar import CalendarLabelsUpdate, CalendarSubscription, PartnerFeedUpdate
from app.schemas.user import HORMONAL_CONTRACEPTION, SCHEDULED_BLEEDING
from app.services.calendar_ics import compute_blocks, render_ics
from app.services.space import Member, can_use_feed, is_locked

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


def _host(request: Request) -> str:
    """Public origin used to build feed URLs (setting first, request host otherwise)."""
    if settings.PUBLIC_BASE_URL:
        return settings.PUBLIC_BASE_URL.rstrip("/")
    return str(request.base_url).rstrip("/")


async def _subscription(
    user: User, request: Request, session: AsyncSession,
) -> CalendarSubscription:
    space = await session.get(Space, user.space_id) if user.space_id else None
    if space is None or not can_use_feed(user, space):
        return CalendarSubscription(
            enabled=False, labels_mode=user.calendar_labels_mode, available=False,
        )
    feed_url: str | None = None
    webcal_url: str | None = None
    if user.calendar_feed_enabled and user.calendar_feed_token:
        base = _host(request)
        feed_url = f"{base}/api/calendar/{user.calendar_feed_token}.ics"
        # webcal:// swaps the scheme so calendar apps trigger the subscribe flow.
        webcal_url = "webcal://" + feed_url.split("://", 1)[-1]
    return CalendarSubscription(
        enabled=user.calendar_feed_enabled,
        labels_mode=user.calendar_labels_mode,
        feed_url=feed_url,
        webcal_url=webcal_url,
        partner_allowed=space.partner_feed_allowed if user.id == space.owner_user_id else None,
    )


async def _require_available(user: User, session: AsyncSession) -> None:
    space = await session.get(Space, user.space_id) if user.space_id else None
    if space is None or not can_use_feed(user, space):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.calendar_not_available")


async def _persist(user: User, session: AsyncSession) -> None:
    user.updated_at = datetime.now(timezone.utc)
    session.add(user)
    await session.commit()
    await session.refresh(user)


@router.get("/subscription", response_model=CalendarSubscription)
async def get_subscription(
    request: Request,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Return the current state of the user's calendar feed."""
    return await _subscription(user, request, session)


@router.post("/subscription/enable", response_model=CalendarSubscription)
async def enable_subscription(
    request: Request,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Enable the feed, minting a secret token on first use."""
    await _require_available(user, session)
    if not user.calendar_feed_token:
        user.calendar_feed_token = secrets.token_urlsafe(32)
    user.calendar_feed_enabled = True
    await _persist(user, session)
    return await _subscription(user, request, session)


@router.post("/subscription/rotate", response_model=CalendarSubscription)
async def rotate_subscription(
    request: Request,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Rotate the token — the previous URL stops working immediately (revocation)."""
    await _require_available(user, session)
    user.calendar_feed_token = secrets.token_urlsafe(32)
    user.calendar_feed_enabled = True
    await _persist(user, session)
    return await _subscription(user, request, session)


@router.patch("/subscription", response_model=CalendarSubscription)
async def update_subscription(
    body: CalendarLabelsUpdate,
    request: Request,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Update the label style (explicit / discreet)."""
    user.calendar_labels_mode = body.labels_mode
    await _persist(user, session)
    return await _subscription(user, request, session)


@router.delete("/subscription", response_model=CalendarSubscription)
async def disable_subscription(
    request: Request,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Disable the feed. The token is kept so re-enabling reuses the same URL."""
    user.calendar_feed_enabled = False
    await _persist(user, session)
    return await _subscription(user, request, session)


@router.put("/partner", response_model=CalendarSubscription)
async def set_partner_feed(
    body: PartnerFeedUpdate,
    request: Request,
    member: Member = Depends(get_active_member),
    session: AsyncSession = Depends(get_session),
):
    """Owner's switch: her partner sees and uses the export only while it is on."""
    if not member.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.owner_only")
    member.space.partner_feed_allowed = body.allowed
    session.add(member.space)
    await session.commit()
    return await _subscription(member.user, request, session)


@router.get("/{token}.ics")
async def get_feed(
    token: str,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """Public, unauthenticated iCal feed. Authorised solely by the URL token."""
    result = await session.exec(
        select(User).where(User.calendar_feed_token == token),
    )
    user = result.first()
    if user is None or not user.calendar_feed_enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="error.calendar_feed_not_found",
        )

    # A locked observer (no consent after the grace period) gets an empty
    # calendar: the subscription stays valid, it just shows nothing.
    space = await session.get(Space, user.space_id) if user.space_id else None
    if space is None or is_locked(user, space) or not can_use_feed(user, space):
        cycles, events = [], []
    else:
        cycles_result = await session.exec(
            select(Cycle)
            .where(Cycle.space_id == space.id)
            .order_by(Cycle.start_date),  # type: ignore[arg-type]
        )
        cycles = list(cycles_result.all())
        events_result = await session.exec(
            select(Event)
            .where(Event.space_id == space.id)
            .order_by(Event.event_date),  # type: ignore[arg-type]
        )
        events = list(events_result.all())

    today = date.today()
    blocks = compute_blocks(
        cycles, events, today,
        hormonal=user.contraception in HORMONAL_CONTRACEPTION,
        forecast=user.contraception in SCHEDULED_BLEEDING,
    )
    body = render_ics(user, blocks, host=_host(request), today=today)
    body_bytes = body.encode("utf-8")

    # Validators aligned on a Google-compatible subscription feed (Google Holidays):
    # the body is byte-stable within a day, so the ETag/Last-Modified are stable and
    # let Google's ingestion detect "unchanged" and 304 cheaply.
    etag = '"' + hashlib.sha256(body_bytes).hexdigest()[:32] + '"'
    day_start = datetime(today.year, today.month, today.day, tzinfo=timezone.utc)
    last_modified = day_start.strftime("%a, %d %b %Y %H:%M:%S GMT")
    headers = {
        # Cacheable + no noindex/no-store: Google's subscription fetcher won't
        # retain the feed otherwise. Access control is the unguessable URL token.
        "Cache-Control": "public, max-age=3600",
        "ETag": etag,
        "Last-Modified": last_modified,
    }

    # Conditional GET: unchanged within the day → 304 (no body).
    if_none_match = request.headers.get("if-none-match", "")
    if etag in (tag.strip() for tag in if_none_match.split(",")):
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)

    return Response(
        content=body,
        media_type="text/calendar; charset=utf-8",
        headers=headers,
    )

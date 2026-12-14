# SPDX-License-Identifier: AGPL-3.0-or-later
"""User routes: profile management and GDPR deletion."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Response, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.deps import get_member
from app.database import get_session
from app.models.magic_link import MagicLinkToken
from app.schemas.user import UserResponse, UserUpdate
from app.services.space import Member, delete_user_and_data

router = APIRouter(prefix="/api/users", tags=["users"])


def _to_response(member: Member) -> UserResponse:
    user, space = member.user, member.space
    return UserResponse(
        id=user.id,
        email=user.email,
        locale=user.locale,
        transparency_status=user.transparency_status,
        transparency_accepted_at=user.transparency_accepted_at,
        partner_nickname=user.partner_nickname,
        partner_pronouns=user.partner_pronouns or "elle",
        expertise_level=user.expertise_level,
        contraception=user.contraception,
        created_at=user.created_at,
        role=user.role,
        is_owner=member.is_owner,
        consent_status=space.consent_status,
        locked=member.locked,
        grace_until=space.grace_until if space.consent_status != "granted" else None,
    )


@router.get("/me", response_model=UserResponse)
async def get_me(member: Member = Depends(get_member)):
    """Return the current user's profile (works even when locked)."""
    return _to_response(member)


@router.patch("/me", response_model=UserResponse)
async def update_me(
    body: UserUpdate,
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    """Update the current user's profile."""
    user = member.user
    if body.locale is not None:
        user.locale = body.locale
    if body.transparency_status is not None:
        user.transparency_status = body.transparency_status
        # Stamp the acceptance the first time the user engages the pact.
        if body.transparency_status != "not_yet" and user.transparency_accepted_at is None:
            user.transparency_accepted_at = datetime.now(timezone.utc)
    if body.partner_nickname is not None:
        user.partner_nickname = body.partner_nickname or None
    if body.partner_pronouns is not None:
        user.partner_pronouns = body.partner_pronouns
    if body.expertise_level is not None:
        user.expertise_level = body.expertise_level
    if body.contraception is not None:
        user.contraception = body.contraception
    user.updated_at = datetime.now(timezone.utc)

    session.add(user)
    await session.commit()
    await session.refresh(user)

    return _to_response(member)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    response: Response,
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    """Delete the current user and their data (GDPR compliance).

    Couple-aware: the owner's deletion removes the whole space; an observer's
    removes his journal and leaves her history untouched.
    """
    user = member.user
    await delete_user_and_data(user, session)
    tokens = await session.exec(select(MagicLinkToken).where(MagicLinkToken.email == user.email))
    for token in tokens.all():
        await session.delete(token)

    await session.delete(user)
    await session.commit()

    # Clear auth cookies
    response.delete_cookie("access_token")
    response.delete_cookie("refresh_token")

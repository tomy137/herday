# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cycle routes: deduced cycles (history), and the days of a period."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.deps import get_active_user
from app.database import get_session
from app.models.cycle import Cycle
from app.models.event import Event
from app.models.user import User
from app.schemas.cycle import CycleResponse, PeriodEndUpdate, PeriodUpdate
from app.services.cycle_engine import (
    MAX_PERIOD_DURATION,
    MIN_CYCLE_LENGTH,
    recalculate_cycles,
)

router = APIRouter(prefix="/api/cycles", tags=["cycles"])

MAX_HISTORY = timedelta(days=365 * 15)


def _to_responses(cycles: list[Cycle]) -> list[CycleResponse]:
    """Most recent first. ``cycles`` must be sorted by start date."""
    followers: list[Cycle | None] = [*cycles[1:], None]
    out = [
        CycleResponse(
            id=c.id,
            start_date=c.start_date,
            end_date=c.end_date,
            period_duration=c.period_duration,
            period_known=c.period_known,
            cycle_length=c.cycle_length,
            length_known=(
                c.end_date is not None
                and c.source == "confirmed"
                and nxt is not None
                and nxt.source == "confirmed"
            ),
            source=c.source,
            confidence=c.confidence,
            created_at=c.created_at,
        )
        for c, nxt in zip(cycles, followers)
    ]
    return out[::-1]


@router.get("", response_model=list[CycleResponse])
async def list_cycles(
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """List all deduced cycles of the couple space, most recent first."""
    result = await session.exec(
        select(Cycle)
        .where(Cycle.space_id == user.space_id)
        .order_by(Cycle.start_date),  # type: ignore[arg-type]
    )
    return _to_responses(list(result.all()))


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=detail)


async def _save_period(
    current_start: date | None, new_start: date, end: date | None, user: User, session: AsyncSession
) -> list[CycleResponse]:
    """Set the first and last day (None = presumed) of the period that began on
    ``current_start``; None logs a period that was never entered. Keyed by date
    because cycles are rebuilt (new ids) at every change.
    """
    events = (
        await session.exec(
            select(Event)
            .where(
                Event.space_id == user.space_id,
                Event.event_type.in_(("period_started", "period_ended")),  # type: ignore[attr-defined]
            )
            .order_by(Event.event_date),  # type: ignore[arg-type]
        )
    ).all()
    starts = [e for e in events if e.event_type == "period_started"]
    moved = [e for e in starts if e.event_date == current_start]
    if current_start is not None and not moved:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="error.cycle_not_found")
    others = [e.event_date for e in starts if e.event_date != current_start]

    # One day of slack for time zones (the client sends its local date).
    limit = date.today() + timedelta(days=1)
    if new_start > limit or (end is not None and end > limit):
        raise _unprocessable("error.date_in_future")
    # A mistyped year would fill decades with estimated cycles.
    if new_start < date.today() - MAX_HISTORY:
        raise _unprocessable("error.date_too_old")
    if new_start != current_start and any(
        abs((d - new_start).days) < MIN_CYCLE_LENGTH for d in others
    ):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="error.period_too_close")
    if end is not None:
        next_start = next((d for d in others if d > new_start), None)
        if end < new_start:
            raise _unprocessable("error.period_end_before_start")
        if (end - new_start).days + 1 > MAX_PERIOD_DURATION or (next_start and end >= next_start):
            raise _unprocessable("error.period_end_too_late")

    old_start = current_start or new_start
    old_next = next((d for d in others if d > old_start), None)
    for event in events:
        if (
            event.event_type == "period_ended"
            and event.event_date >= old_start
            and (old_next is None or event.event_date < old_next)
        ):
            await session.delete(event)
    if current_start is None:
        moved = [Event(
            user_id=user.id, space_id=user.space_id, event_type="period_started", event_date=new_start,
        )]
    for event in moved:
        event.event_date = new_start
        session.add(event)
    if end is not None:
        session.add(Event(
            user_id=user.id, space_id=user.space_id, event_type="period_ended", event_date=end,
        ))
    await session.flush()
    cycles = await recalculate_cycles(user.space_id, session, user.id)
    await session.commit()
    return _to_responses(cycles)


@router.post("", response_model=list[CycleResponse], status_code=status.HTTP_201_CREATED)
async def add_period(
    body: PeriodUpdate,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Log a period that was missed at the time (first day, last day if known)."""
    return await _save_period(None, body.start_date, body.end_date, user, session)


@router.put("/{start_date}", response_model=list[CycleResponse])
async def update_period(
    start_date: date,
    body: PeriodUpdate,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Correct the first and last day of a past or current period, in one go."""
    return await _save_period(start_date, body.start_date, body.end_date, user, session)


@router.put("/{start_date}/period-end", response_model=list[CycleResponse])
async def set_period_end(
    start_date: date,
    body: PeriodEndUpdate,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Enter, correct or clear the last day of the period that began on ``start_date``."""
    return await _save_period(start_date, start_date, body.end_date, user, session)

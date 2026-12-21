# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cycle routes: deduced cycles (history), and the last day of a period."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.deps import get_active_user
from app.database import get_session
from app.models.cycle import Cycle
from app.models.event import Event
from app.models.user import User
from app.schemas.cycle import CycleResponse, PeriodEndUpdate
from app.services.cycle_engine import MAX_PERIOD_DURATION, recalculate_cycles

router = APIRouter(prefix="/api/cycles", tags=["cycles"])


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


@router.put("/{start_date}/period-end", response_model=list[CycleResponse])
async def set_period_end(
    start_date: date,
    body: PeriodEndUpdate,
    user: User = Depends(get_active_user),
    session: AsyncSession = Depends(get_session),
):
    """Enter, correct or clear the last day of the period that began on ``start_date``.

    Keyed by date because cycles are rebuilt (new ids) at every change.
    """
    events = (
        await session.exec(
            select(Event)
            .where(
                Event.space_id == user.space_id,
                Event.event_type.in_(("period_started", "period_ended")),  # type: ignore[attr-defined]
                Event.event_date >= start_date,
            )
            .order_by(Event.event_date),  # type: ignore[arg-type]
        )
    ).all()
    starts = [e.event_date for e in events if e.event_type == "period_started"]
    if start_date not in starts:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="error.cycle_not_found")
    next_start = next((d for d in starts if d > start_date), None)

    end = body.end_date
    if end is not None:
        # One day of slack for time zones (the client sends its local date).
        if end > date.today() + timedelta(days=1):
            raise _unprocessable("error.date_in_future")
        if end < start_date:
            raise _unprocessable("error.period_end_before_start")
        if (end - start_date).days + 1 > MAX_PERIOD_DURATION or (next_start and end >= next_start):
            raise _unprocessable("error.period_end_too_late")

    for event in events:
        if event.event_type == "period_ended" and (next_start is None or event.event_date < next_start):
            await session.delete(event)
    if end is not None:
        session.add(Event(
            user_id=user.id, space_id=user.space_id, event_type="period_ended", event_date=end,
        ))
    await session.flush()
    cycles = await recalculate_cycles(user.space_id, session, user.id)
    await session.commit()
    return _to_responses(cycles)

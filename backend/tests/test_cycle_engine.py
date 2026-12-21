# SPDX-License-Identifier: AGPL-3.0-or-later
"""Unit tests for the cycle inference engine.

Uses an in-memory SQLite database so tests are fast and self-contained.
"""

import json
import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel import SQLModel
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.cycle import Cycle
from app.models.event import Event
from app.models.user import User
from app.services.cycle_engine import (
    PARENT_OF_SUBPHASE,
    Phase,
    SystemState,
    calculate_phase,
    get_system_state,
    parent_phase_of,
    recalculate_cycles,
)

# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

TEST_ENGINE = create_async_engine("sqlite+aiosqlite://", echo=False)


@pytest.fixture(autouse=True)
async def setup_db():
    """Create tables before each test and drop them after."""
    async with TEST_ENGINE.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    yield
    async with TEST_ENGINE.begin() as conn:
        await conn.run_sync(SQLModel.metadata.drop_all)


@pytest.fixture
async def session():
    """Provide an async session bound to the in-memory engine."""
    async with AsyncSession(TEST_ENGINE) as s:
        yield s


@pytest.fixture
async def user(session: AsyncSession) -> User:
    """Create a test user."""
    u = User(email="test@example.com")
    session.add(u)
    await session.commit()
    await session.refresh(u)
    return u


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_event(
    user_id: uuid.UUID,
    event_type: str,
    event_date: date,
    confidence: float = 1.0,
) -> Event:
    return Event(
        user_id=user_id,
        space_id=user_id,
        event_type=event_type,
        event_date=event_date,
        confidence=confidence,
    )


# ---------------------------------------------------------------------------
# Tests: system state
# ---------------------------------------------------------------------------


async def test_no_events_returns_unknown(session: AsyncSession, user: User):
    """With no events, recalculate produces no cycles and state is UNKNOWN."""
    cycles = await recalculate_cycles(user.id, session, user.id)
    assert cycles == []
    assert get_system_state(cycles) == SystemState.UNKNOWN


async def test_single_period_started_creates_cycle(
    session: AsyncSession,
    user: User,
):
    """A single period_started event creates one confirmed cycle."""
    event = _make_event(user.id, "period_started", date(2026, 1, 1))
    session.add(event)
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    assert len(cycles) == 1
    assert cycles[0].source == "confirmed"
    assert cycles[0].start_date == date(2026, 1, 1)
    assert get_system_state(cycles) == SystemState.PARTIAL


async def test_period_started_and_ended(session: AsyncSession, user: User):
    """period_started + period_ended sets the period_duration correctly."""
    session.add(_make_event(user.id, "period_started", date(2026, 1, 1)))
    session.add(_make_event(user.id, "period_ended", date(2026, 1, 5)))
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    assert len(cycles) == 1
    assert cycles[0].period_duration == 5  # Jan 1 to Jan 5 inclusive


async def test_two_cycles_learning_state(session: AsyncSession, user: User):
    """Two period_started events produce two cycles in LEARNING state."""
    session.add(_make_event(user.id, "period_started", date(2026, 1, 1)))
    session.add(_make_event(user.id, "period_started", date(2026, 1, 29)))
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    assert len(cycles) == 2
    assert get_system_state(cycles) == SystemState.LEARNING
    # First cycle should have cycle_length = 28
    assert cycles[0].cycle_length == 28


async def test_false_alarm_short_cycle_not_counted(
    session: AsyncSession,
    user: User,
):
    """A false-alarm re-declaration must not inflate confidence.

    Two ``period_started`` two days apart produce a 2-day "cycle". That span is
    an artefact, not a real cycle, so the state must stay PARTIAL (one real
    cycle), never jump to LEARNING.
    """
    session.add(_make_event(user.id, "period_started", date(2026, 1, 1)))
    session.add(_make_event(user.id, "period_started", date(2026, 1, 3)))
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    short = [c for c in cycles if c.cycle_length == 2]
    assert len(short) == 1  # the artefact cycle still exists in history...
    assert get_system_state(cycles) == SystemState.PARTIAL  # ...but doesn't count


async def test_three_cycles_confident_state(session: AsyncSession, user: User):
    """Three confirmed cycles produce CONFIDENT state."""
    session.add(_make_event(user.id, "period_started", date(2026, 1, 1)))
    session.add(_make_event(user.id, "period_started", date(2026, 1, 29)))
    session.add(_make_event(user.id, "period_started", date(2026, 2, 26)))
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    assert len(cycles) == 3
    assert get_system_state(cycles) == SystemState.CONFIDENT


# ---------------------------------------------------------------------------
# Tests: phase calculation
# ---------------------------------------------------------------------------


def _make_cycles_for_phase_tests() -> list[Cycle]:
    """Helper: create cycles for phase calculation tests.

    Cycle starts Jan 1, 28-day cycle, 5-day period.
    """
    uid = uuid.uuid4()
    return [
        Cycle(
            user_id=uid,
            start_date=date(2026, 1, 1),
            end_date=date(2026, 1, 28),
            period_duration=5,
            cycle_length=28,
            source="confirmed",
            confidence=1.0,
        ),
        Cycle(
            user_id=uid,
            start_date=date(2026, 1, 29),
            period_duration=5,
            cycle_length=28,
            source="confirmed",
            confidence=1.0,
        ),
        Cycle(
            user_id=uid,
            start_date=date(2026, 2, 26),
            period_duration=5,
            source="confirmed",
            confidence=1.0,
        ),
    ]


def test_phase_calculation_menstruation():
    """Day 1-5 should be MENSTRUATION phase."""
    cycles = _make_cycles_for_phase_tests()
    # Day 3 of the cycle (Jan 3)
    info = calculate_phase(date(2026, 1, 3), cycles)
    assert info["phase"] == Phase.MENSTRUATION.value
    assert info["day_in_cycle"] == 3


def test_phase_calculation_post_menstrual():
    """After period ends, before the pre-ovulatory window, should be POST_MENSTRUAL."""
    cycles = _make_cycles_for_phase_tests()
    # Day 8 of cycle (Jan 8) -- period_duration=5, ovulation_day=14.
    # ovu_window_start=12, pre_ovulatory starts at 12-2=10; day 8 < 10 -> POST_MENSTRUAL
    info = calculate_phase(date(2026, 1, 8), cycles)
    assert info["phase"] == Phase.POST_MENSTRUAL.value
    assert info["day_in_cycle"] == 8


def test_phase_calculation_pre_ovulatory():
    """The 2 days just before the fertile window should be PRE_OVULATORY."""
    cycles = _make_cycles_for_phase_tests()
    # Day 11 of cycle -- ovu_window_start=12, pre_ovulatory = days 10..11
    info = calculate_phase(date(2026, 1, 11), cycles)
    assert info["phase"] == Phase.PRE_OVULATORY.value
    assert info["day_in_cycle"] == 11


def test_phase_calculation_ovulation():
    """Ovulation window: ovulation_day-2 to ovulation_day+2.

    With cycle_length=28, ovulation_day = 28 - 14 = 14.
    Window: day 12 to day 16.
    """
    cycles = _make_cycles_for_phase_tests()
    # Day 14 of cycle (Jan 14)
    info = calculate_phase(date(2026, 1, 14), cycles)
    assert info["phase"] == Phase.OVULATION.value
    assert info["day_in_cycle"] == 14


def test_phase_calculation_post_ovulatory():
    """After the ovulation window, before the PMS window, should be POST_OVULATORY."""
    cycles = _make_cycles_for_phase_tests()
    # Day 20 of cycle (Jan 20) -- after ovu_window_end (16), before pre_menstrual_start (23)
    info = calculate_phase(date(2026, 1, 20), cycles)
    assert info["phase"] == Phase.POST_OVULATORY.value
    assert info["day_in_cycle"] == 20


def test_phase_calculation_pre_menstrual():
    """The last 6 days of the cycle should be PRE_MENSTRUAL (PMS window)."""
    cycles = _make_cycles_for_phase_tests()
    # Day 25 of cycle -- pre_menstrual_start = 28-6+1 = 23; day 25 >= 23 -> PRE_MENSTRUAL
    info = calculate_phase(date(2026, 1, 25), cycles)
    assert info["phase"] == Phase.PRE_MENSTRUAL.value
    assert info["day_in_cycle"] == 25


def test_outlier_cycle_length_excluded_from_average():
    """A missed-log outlier (e.g. a 56-day span) must not skew the predicted
    cycle length — regression for the "graph axis at J42" report."""
    uid = uuid.uuid4()
    cycles = [
        Cycle(user_id=uid, start_date=date(2026, 2, 23), end_date=date(2026, 3, 21),
              period_duration=5, cycle_length=27, source="confirmed", confidence=1.0),
        Cycle(user_id=uid, start_date=date(2026, 3, 22), end_date=date(2026, 5, 16),
              period_duration=5, cycle_length=56, source="confirmed", confidence=1.0),
        Cycle(user_id=uid, start_date=date(2026, 5, 17),
              period_duration=5, source="confirmed", confidence=1.0),
    ]
    info = calculate_phase(date(2026, 6, 1), cycles)
    # 56 is dropped; only 27 remains. Without the guard this was round(41.5)=42.
    assert info["cycle_length"] == 27


# ---------------------------------------------------------------------------
# Tests: parent-phase mapping
# ---------------------------------------------------------------------------


def test_parent_phase_mapping():
    """Every sub-phase maps to exactly one of the four parent phases."""
    assert parent_phase_of(Phase.MENSTRUATION) == "menstrual"
    assert parent_phase_of(Phase.POST_MENSTRUAL) == "follicular"
    assert parent_phase_of(Phase.PRE_OVULATORY) == "follicular"
    assert parent_phase_of(Phase.OVULATION) == "ovulatory"
    assert parent_phase_of(Phase.POST_OVULATORY) == "luteal"
    assert parent_phase_of(Phase.PRE_MENSTRUAL) == "luteal"
    # accepts the string value too
    assert parent_phase_of("menstruation") == "menstrual"
    # all six sub-phases are covered
    assert set(PARENT_OF_SUBPHASE.keys()) == set(Phase)


# ---------------------------------------------------------------------------
# Tests: parent phase exposed by calculate_phase
# ---------------------------------------------------------------------------


def test_calculate_phase_exposes_parent():
    """calculate_phase returns the parent-phase grouping for the échos."""
    cycles = _make_cycles_for_phase_tests()
    info = calculate_phase(date(2026, 1, 3), cycles)
    assert info["phase"] == Phase.MENSTRUATION.value
    assert info["parent_phase"] == "menstrual"


async def test_cycle_length_info_applies(session: AsyncSession, user: User):
    """A cycle_length_info event applies its metadata length (regression: the
    engine used to read the SQLAlchemy-reserved ``metadata`` attribute)."""
    session.add(_make_event(user.id, "period_started", date(2026, 1, 1)))
    session.add(
        Event(
            user_id=user.id,
            space_id=user.id,
            event_type="cycle_length_info",
            event_date=date(2026, 1, 2),
            metadata_json=json.dumps({"cycle_length": 30}),
        )
    )
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)
    confirmed = [c for c in cycles if c.source == "confirmed"]
    assert confirmed[0].cycle_length == 30


async def test_long_gap_splits_into_coherent_cycles(session: AsyncSession, user: User):
    """An 8-week gap between logged periods is modelled as multiple coherent
    cycles (one gap-filled/inferred), not a single stretched 56-day cycle."""
    session.add(_make_event(user.id, "period_started", date(2026, 3, 22)))
    session.add(_make_event(user.id, "period_started", date(2026, 5, 17)))  # +56 days
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    # No cycle remains implausibly long.
    lengths = [c.cycle_length for c in cycles if c.cycle_length is not None]
    assert lengths and all(length <= 45 for length in lengths)
    # A gap-filled inferred cycle was inserted mid-gap (around mid-April).
    inferred = [c for c in cycles if c.source == "inferred"]
    assert len(inferred) == 1
    assert date(2026, 4, 10) <= inferred[0].start_date <= date(2026, 4, 28)


# ---------------------------------------------------------------------------
# Tests: event deletion recalculation
# ---------------------------------------------------------------------------


async def test_delete_event_recalculates(session: AsyncSession, user: User):
    """Deleting an event and recalculating should update cycles."""
    e1 = _make_event(user.id, "period_started", date(2026, 1, 1))
    e2 = _make_event(user.id, "period_started", date(2026, 1, 29))
    session.add(e1)
    session.add(e2)
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)
    assert len(cycles) == 2

    # Delete second event
    await session.delete(e2)
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)
    assert len(cycles) == 1
    assert cycles[0].start_date == date(2026, 1, 1)


# ---------------------------------------------------------------------------
# Tests: inferred cycles from period_predicted
# ---------------------------------------------------------------------------


async def test_period_predicted_adjusts_next_cycle(
    session: AsyncSession,
    user: User,
):
    """A period_predicted event creates an inferred cycle with lower confidence."""
    session.add(
        _make_event(user.id, "period_predicted", date(2026, 1, 15), confidence=0.6),
    )
    await session.flush()

    cycles = await recalculate_cycles(user.id, session, user.id)

    assert len(cycles) == 1
    assert cycles[0].source == "inferred"
    assert cycles[0].confidence == pytest.approx(0.3)  # 0.6 * 0.5
    assert get_system_state(cycles) == SystemState.ESTIMATING


# ---------------------------------------------------------------------------
# Tests: ranges and confidence
# ---------------------------------------------------------------------------


def _history(*lengths: int) -> list[Cycle]:
    """Measured cycles of these lengths, then the one in progress."""
    uid = uuid.uuid4()
    start = date(2026, 1, 1)
    cycles = []
    for length in lengths:
        end = start + timedelta(days=length)
        cycles.append(Cycle(
            user_id=uid, start_date=start, end_date=end - timedelta(days=1),
            cycle_length=length, period_duration=5, source="confirmed", confidence=1.0,
        ))
        start = end
    cycles.append(Cycle(user_id=uid, start_date=start, period_duration=5, source="confirmed", confidence=1.0))
    return cycles


def test_ovulation_is_a_range_of_eight_days_for_regular_cycles():
    cycles = _history(28, 28, 28, 28, 28, 28)
    start = cycles[-1].start_date
    info = calculate_phase(start, cycles)
    assert info["ovulation_from"] == start + timedelta(days=11)  # day 12
    assert info["ovulation_to"] == start + timedelta(days=18)    # day 19
    possible = [
        d for d in range(1, 29)
        if calculate_phase(start + timedelta(days=d - 1), cycles)["ovulation_possible"]
    ]
    assert possible == list(range(12, 20))


def test_next_period_range_follows_her_own_variability():
    def width(*lengths: int) -> int:
        cycles = _history(*lengths)
        info = calculate_phase(cycles[-1].start_date, cycles)
        return (info["next_period_to"] - info["next_period_from"]).days

    regular = width(28, 28, 28, 28, 28, 28)
    irregular = width(22, 36, 25, 38, 24, 35)
    assert regular < width() < irregular  # width(): nothing measured yet, typical spread


def test_confidence_is_never_full_and_drops_when_irregular():
    regular = _history(28, 29, 28, 27, 28, 28)
    irregular = _history(22, 36, 25, 38, 24, 35)
    assert calculate_phase(regular[-1].start_date, regular)["confidence"] == 0.75
    assert calculate_phase(irregular[-1].start_date, irregular)["confidence"] == 0.5


def test_overdue_cycle_has_no_ranges():
    cycles = _history(28, 28)
    info = calculate_phase(cycles[-1].start_date + timedelta(days=30), cycles)
    assert info["next_period_from"] is None
    assert info["ovulation_from"] is None


def test_ovulation_range_never_starts_during_the_period():
    cycles = _history(20, 20, 20)
    for cycle in cycles:
        cycle.period_duration = 8
        cycle.period_known = True
    info = calculate_phase(cycles[-1].start_date, cycles)
    assert info["ovulation_from"] >= cycles[-1].start_date + timedelta(days=8)
    assert info["ovulation_to"] >= info["ovulation_from"]

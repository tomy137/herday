# SPDX-License-Identifier: AGPL-3.0-or-later
"""Phase and calendar response schemas."""

from datetime import date

from pydantic import BaseModel


class PhaseInfo(BaseModel):
    """Current phase information for a given date."""

    phase: str
    day_in_cycle: int
    cycle_length: int
    confidence: float
    system_state: str
    next_period_in: int | None
    phase_ends_in: int | None = None
    # Length of this cycle's period, and whether its last day was entered.
    period_duration: int = 5
    period_known: bool = False
    # Presumed length of the next period (her average).
    next_period_duration: int = 5
    # Start of the cycle in progress; null once it is overdue (projected days).
    cycle_start: date | None = None
    # Estimated dates; the next period also has a range (its margin), from her own
    # variability. Null once the cycle is overdue.
    fertile: bool = False
    ovulation_day: bool = False
    fertile_from: date | None = None
    fertile_to: date | None = None
    ovulation_date: date | None = None
    next_period_date: date | None = None
    next_period_from: date | None = None
    next_period_to: date | None = None
    tips: list[str]
    # 4-phase grouping used by the échos
    parent_phase: str | None = None


class CalendarDay(BaseModel):
    """Phase and event info for a single calendar day."""

    date: date
    phase: str | None
    confidence: float
    events: list[str]
    day_in_cycle: int | None = None
    # Length of the period of that day's cycle.
    period_duration: int | None = None
    # Real length of a finished cycle, predicted one otherwise.
    cycle_length: int | None = None
    fertile: bool = False
    ovulation_day: bool = False
    # Bleeding day of a logged period, as opposed to a projected one.
    period_logged: bool = False
    parent_phase: str | None = None
    has_journal: bool = False
    # The partner shared a note that day (never set for a personal note alone).
    has_partner_journal: bool = False


class CalendarMonth(BaseModel):
    """All days in a calendar month."""

    days: list[CalendarDay]

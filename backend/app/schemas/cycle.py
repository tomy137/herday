# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cycle response schemas."""

import uuid
from datetime import date, datetime

from pydantic import BaseModel


class CycleResponse(BaseModel):
    """Schema for returning a cycle."""

    id: uuid.UUID
    start_date: date
    end_date: date | None
    period_duration: int | None
    # False: presumed from her average (or 5 days), nobody entered the last day.
    period_known: bool
    cycle_length: int | None
    # Both this period start and the next one were entered. False for the cycle
    # in progress and for the ones filled in over a missed log.
    length_known: bool
    source: str
    confidence: float
    created_at: datetime


class PeriodEndUpdate(BaseModel):
    """Last day of the period (included); null goes back to the presumed length."""

    end_date: date | None


class PeriodUpdate(BaseModel):
    """First and last day of a period; no last day = presumed."""

    start_date: date
    end_date: date | None = None

# SPDX-License-Identifier: AGPL-3.0-or-later
"""« Et toi, ça va ? » — the menstruating person's private check-in.

Inspired by the violentomètre. Answers are encrypted at rest (Fernet) and never
sent back to any app, hers included: someone holding her phone must find nothing
to read. They only serve to offer her help when they add up. Nothing here may
influence what the partner sees: no route, e-mail or widget reads this table.
"""

import uuid
from datetime import datetime

from sqlmodel import Field, SQLModel

from app.models.space import utcnow_naive


class WellbeingCheck(SQLModel, table=True):
    __tablename__ = "wellbeing_check"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(index=True)
    # Fernet token of a JSON {"level": ..., "note": ...}.
    payload_enc: str
    created_at: datetime = Field(default_factory=utcnow_naive)


class WellbeingPref(SQLModel, table=True):
    """Per-user rhythm of the check-in (kept out of the user table on purpose)."""

    __tablename__ = "wellbeing_pref"

    user_id: uuid.UUID = Field(primary_key=True)
    enabled: bool = Field(default=True)
    next_at: datetime | None = Field(default=None)

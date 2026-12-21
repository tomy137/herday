# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space schemas."""

import uuid
from datetime import date, datetime

from pydantic import BaseModel, EmailStr


class SpaceMember(BaseModel):
    id: uuid.UUID
    email: str
    role: str | None
    is_me: bool
    # Since when this person uses the app (account creation).
    since: date


class SpaceInvite(BaseModel):
    email: str
    role: str
    sent_at: datetime | None
    can_resend: bool


class SpaceStatus(BaseModel):
    role: str | None
    is_owner: bool
    consent_status: str
    locked: bool
    grace_until: datetime | None
    members: list[SpaceMember]
    invite: SpaceInvite | None
    # Cycles her partner brought along, awaiting her decision (owner only).
    import_candidate_cycles: int | None = None


class RoleChoice(BaseModel):
    role: str


class InviteRequest(BaseModel):
    email: EmailStr


class InviteInfo(BaseModel):
    """Public view of an invitation (no cycle data)."""

    inviter_email: str | None
    invitee_email: str
    invitee_role: str
    # Since when the inviter uses the app, so she knows before accepting.
    inviter_since: date | None = None


class HistorySummary(BaseModel):
    count: int
    first: date
    last: date


class InviteHistories(BaseModel):
    """What each side logged, so she chooses knowingly."""

    yours: HistorySummary
    theirs: HistorySummary
    # Dates she hasn't logged herself, added if both are put together.
    added: int


class AcceptRequest(BaseModel):
    keep: str | None = None  # both | mine — only when both sides have history


class ImportDecision(BaseModel):
    action: str  # import | discard

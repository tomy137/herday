# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space: the shared cycle data belongs to a space, owned by the
menstruating person.

An observer (the partner) can start alone, but the space stays ``pending``
until the menstruating person accepts the invitation. After a grace period
(``grace_until``) a pending observer is locked out of the cycle data.
"""

import uuid
from datetime import datetime, timezone

from sqlmodel import Field, SQLModel

# Days an observer may use the app before the partner's consent is required.
GRACE_DAYS = 7
# Max invitation e-mails per space within INVITE_WINDOW (anti-spam). The
# counter resets after the window, so a few typos never block anyone for good.
MAX_INVITES = 3
INVITE_WINDOW_HOURS = 24
# A reminder to the SAME address waits this long after the previous e-mail
# (changing the address, e.g. after a typo, is not delayed).
RESEND_COOLDOWN_HOURS = 12
# An invitation link also signs the invitee in (it was sent to her mailbox,
# like a magic link), so it expires and works only once.
INVITE_TTL_DAYS = 14


def utcnow_naive() -> datetime:
    """UTC now as a naive datetime (SQLite stores naive values)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Space(SQLModel, table=True):
    __tablename__ = "space"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    # The menstruating person. None until she has joined (observer-first start).
    owner_user_id: uuid.UUID | None = Field(default=None, index=True)
    # pending | granted. A declined invitation is NOT exposed: the space simply
    # stays pending, so the observer can't tell a refusal from no answer yet.
    consent_status: str = Field(default="pending")
    consented_at: datetime | None = Field(default=None)
    grace_until: datetime | None = Field(default=None)
    # Calendar export (iCal) for the partner: hidden from them until she turns it on.
    partner_feed_allowed: bool = Field(default=False)

    # Pending invitation (one at a time).
    invite_email: str | None = Field(default=None)
    invite_token: str | None = Field(default=None, index=True)
    # Role the invitee will take: menstruating | observer.
    invite_role: str | None = Field(default=None)
    invite_sent_at: datetime | None = Field(default=None)
    invite_send_count: int = Field(default=0)
    # Lower-cased addresses that declined; never e-mailed again from this space.
    declined_emails: str | None = Field(default=None)

    # When an observer with his own cycle history joins her space, his old
    # space is kept aside until she decides whether to import that history.
    import_candidate_space_id: uuid.UUID | None = Field(default=None)

    created_at: datetime = Field(default_factory=utcnow_naive)

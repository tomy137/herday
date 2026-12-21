# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space logic: membership, consent lock, invitations, merging.

Rules (see the « mode couple » plan):
- A space belongs to the menstruating person (``owner_user_id``).
- An observer may start alone; the space stays ``pending`` until she accepts.
  After ``grace_until`` a pending observer is locked out of the cycle data.
- A declined invitation is never exposed: the space just stays pending.
- When two people who each had a space join, there is ONE space in the end,
  owned by her. Journals follow their author. If both spaces hold period
  dates, SHE chooses, knowing what each side holds: put them together (her date
  wins when both logged the same period) or keep hers only (the other ones are
  set aside, she can still add them later). Neither choice erases a history.
"""

import secrets
import uuid
from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import HTTPException, status
from sqlmodel import func, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.cycle import Cycle
from app.models.event import Event
from app.models.journal import JournalEntry
from app.models.space import (
    GRACE_DAYS,
    INVITE_TTL_DAYS,
    INVITE_WINDOW_HOURS,
    MAX_INVITES,
    RESEND_COOLDOWN_HOURS,
    Space,
    utcnow_naive,
)
from app.models.user import User
from app.services.auth import is_demo_email
from app.services.cycle_engine import MIN_CYCLE_LENGTH, recalculate_cycles

ROLES = ("menstruating", "observer")


def can_use_feed(user: User, space: Space) -> bool:
    """Calendar export: always hers, the partner's only once she has turned it on."""
    if user.id == space.owner_user_id or user.role == "menstruating":
        return True
    return space.consent_status == "granted" and space.partner_feed_allowed


def is_locked(user: User, space: Space) -> bool:
    """A non-menstruating member without consent, past the grace period."""
    if user.role == "menstruating" or space.consent_status == "granted":
        return False
    if space.grace_until is None:
        return False
    return utcnow_naive() > space.grace_until


@dataclass
class Member:
    user: User
    space: Space

    @property
    def role(self) -> str | None:
        return self.user.role

    @property
    def is_owner(self) -> bool:
        return self.space.owner_user_id == self.user.id

    @property
    def locked(self) -> bool:
        return is_locked(self.user, self.space)


def _new_space(user: User) -> Space:
    space = Space(grace_until=utcnow_naive() + timedelta(days=GRACE_DAYS))
    # The App Store review account must never be locked.
    if is_demo_email(user.email):
        space.consent_status = "granted"
        space.consented_at = utcnow_naive()
    return space


async def ensure_space(user: User, session: AsyncSession) -> Space:
    """Return the user's space, creating a fresh pending one if needed."""
    if user.space_id is not None:
        space = await session.get(Space, user.space_id)
        if space is not None:
            return space
    space = _new_space(user)
    session.add(space)
    user.space_id = space.id
    session.add(user)
    await session.commit()
    await session.refresh(user)
    await session.refresh(space)
    return space


async def _rows(model, session: AsyncSession, *where) -> list:
    return list((await session.exec(select(model).where(*where))).all())


async def _delete_rows(model, session: AsyncSession, *where) -> None:
    for row in await _rows(model, session, *where):
        await session.delete(row)


async def members_of(space_id: uuid.UUID, session: AsyncSession) -> list[User]:
    return await _rows(User, session, User.space_id == space_id)


async def _others(space_id: uuid.UUID, user_id: uuid.UUID, session: AsyncSession) -> list[User]:
    """Members of the space other than ``user_id``."""
    return [u for u in await members_of(space_id, session) if u.id != user_id]


async def _has_history(space_id: uuid.UUID, session: AsyncSession) -> bool:
    result = await session.exec(
        select(Event.id).where(Event.space_id == space_id).limit(1)
    )
    return result.first() is not None


async def _count_cycles(space_id: uuid.UUID, session: AsyncSession) -> int:
    return len(await _rows(Cycle, session, Cycle.space_id == space_id, Cycle.source == "confirmed"))


async def _delete_history(space_id: uuid.UUID, session: AsyncSession) -> None:
    for model in (Event, Cycle):
        await _delete_rows(model, session, model.space_id == space_id)
    await session.flush()


def _to_add(hers: list[Event], other: list[Event]) -> list[Event]:
    """What ``other`` brings to her history: anything she hasn't logged herself.

    Two starts (or ends) closer than the shortest cycle are the same period.
    """
    def known(ev: Event) -> bool:
        same = [h for h in hers if h.event_type == ev.event_type]
        if ev.event_type in ("period_started", "period_ended"):
            return any(abs((h.event_date - ev.event_date).days) < MIN_CYCLE_LENGTH for h in same)
        if ev.event_type == "cycle_length_info":
            return bool(same)
        return any(h.event_date == ev.event_date for h in same)

    return [ev for ev in other if not known(ev)]


async def _merge_history(
    hers: uuid.UUID, other: uuid.UUID, dst: uuid.UUID, session: AsyncSession
) -> None:
    """Gather both histories in ``dst`` (one of the two); the caller recalculates."""
    her_events = await _rows(Event, session, Event.space_id == hers)
    other_events = await _rows(Event, session, Event.space_id == other)
    kept = {ev.id for ev in [*her_events, *_to_add(her_events, other_events)]}
    for ev in [*her_events, *other_events]:
        if ev.id in kept:
            ev.space_id = dst
            session.add(ev)
        else:
            await session.delete(ev)
    await _delete_rows(Cycle, session, Cycle.space_id.in_([hers, other]))  # type: ignore[attr-defined]
    await session.flush()


async def _swap_history(a: uuid.UUID, b: uuid.UUID, session: AsyncSession) -> None:
    events_a = await _rows(Event, session, Event.space_id == a)
    events_b = await _rows(Event, session, Event.space_id == b)
    for ev in events_a:
        ev.space_id = b
        session.add(ev)
    for ev in events_b:
        ev.space_id = a
        session.add(ev)
    await session.flush()


@dataclass
class Histories:
    """Both sides' period starts, shown to her before she chooses."""

    yours: list[date]
    theirs: list[date]
    added: int  # how many of theirs she hasn't logged herself

    @property
    def needs_choice(self) -> bool:
        return bool(self.yours) and self.added > 0


async def _histories(hers: uuid.UUID, other: uuid.UUID, session: AsyncSession) -> Histories:
    def starts(events: list[Event]) -> list[date]:
        return sorted(e.event_date for e in events if e.event_type == "period_started")

    her_events = await _rows(Event, session, Event.space_id == hers)
    other_events = await _rows(Event, session, Event.space_id == other)
    return Histories(
        yours=starts(her_events),
        theirs=starts(other_events),
        added=len(starts(_to_add(her_events, other_events))),
    )


async def invite_histories(token: str, session: AsyncSession) -> Histories | None:
    """Both histories, when the invited person has to choose; the link proves who asks."""
    target = await space_by_token(token, session)
    if target.invite_role != "menstruating":
        return None
    invitee = (await _rows(User, session, func.lower(User.email) == (target.invite_email or "").lower()))[:1]
    if not invitee or invitee[0].space_id in (None, target.id):
        return None
    histories = await _histories(invitee[0].space_id, target.id, session)
    return histories if histories.needs_choice else None


async def _move_journal(user_id: uuid.UUID, dst: uuid.UUID, session: AsyncSession) -> None:
    for entry in await _rows(JournalEntry, session, JournalEntry.user_id == user_id):
        entry.space_id = dst
        session.add(entry)
    await session.flush()


async def _delete_space(space: Space, session: AsyncSession) -> None:
    await _delete_history(space.id, session)
    await session.delete(space)
    await session.flush()


def _grant(space: Space, owner: User) -> None:
    """``owner`` (the menstruating person) holds the space: consent given."""
    space.owner_user_id = owner.id
    space.consent_status = "granted"
    space.consented_at = utcnow_naive()
    space.grace_until = None


def _invite_window_over(space: Space) -> bool:
    sent = space.invite_sent_at
    return sent is None or utcnow_naive() - sent > timedelta(hours=INVITE_WINDOW_HOURS)


def can_send_invite(space: Space) -> bool:
    """At most MAX_INVITES e-mails per window; the counter then starts over."""
    return _invite_window_over(space) or space.invite_send_count < MAX_INVITES


def _resend_too_soon(space: Space) -> bool:
    sent = space.invite_sent_at
    return sent is not None and utcnow_naive() - sent < timedelta(hours=RESEND_COOLDOWN_HOURS)


def can_remind(space: Space) -> bool:
    """A reminder to the current address is allowed (quota and cooldown)."""
    return bool(space.invite_email) and can_send_invite(space) and not _resend_too_soon(space)


def _clear_invite(space: Space) -> None:
    space.invite_email = None
    space.invite_token = None
    space.invite_role = None


def _declined(space: Space) -> set[str]:
    return set(filter(None, (space.declined_emails or "").split(",")))


# ---------------------------------------------------------------------------
# Role choice (onboarding)
# ---------------------------------------------------------------------------


async def choose_role(member: Member, role: str, session: AsyncSession) -> None:
    """Pick « c'est mon cycle » or « je suis le/la partenaire », once.

    The role can't be switched afterwards: otherwise a locked observer could
    escape the consent requirement by re-declaring himself.
    """
    if role not in ROLES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "error.invalid_role")
    if member.user.role is not None:
        if member.user.role == role:
            return
        raise HTTPException(status.HTTP_409_CONFLICT, "error.role_already_set")
    if await _others(member.space.id, member.user.id, session):
        raise HTTPException(status.HTTP_409_CONFLICT, "error.role_already_set")

    space = member.space
    member.user.role = role
    if role == "menstruating":
        _grant(space, member.user)
    elif space.consent_status != "granted":
        space.grace_until = utcnow_naive() + timedelta(days=GRACE_DAYS)
    session.add(member.user)
    session.add(space)
    await session.commit()


# ---------------------------------------------------------------------------
# Invitations
# ---------------------------------------------------------------------------


async def create_invite(member: Member, email: str, session: AsyncSession) -> tuple[Space, bool]:
    """Prepare an invitation. Returns (space, should_send_email).

    The e-mail is not re-sent to an address that already declined, but the
    response is identical so the observer can't tell.
    """
    space = member.space
    email = email.strip().lower()
    if member.role is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "error.role_required")
    if email == member.user.email.lower():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "error.invite_self")

    if member.role == "observer":
        if space.owner_user_id is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "error.space_complete")
        invite_role = "menstruating"
    else:
        if not member.is_owner:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "error.owner_only")
        observers = [u for u in await members_of(space.id, session) if u.role == "observer"]
        if observers:
            raise HTTPException(status.HTTP_409_CONFLICT, "error.space_complete")
        invite_role = "observer"

    if not can_send_invite(space):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "error.invite_limit")
    if email == (space.invite_email or "") and _resend_too_soon(space):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "error.resend_too_soon")
    if _invite_window_over(space):
        space.invite_send_count = 0

    space.invite_email = email
    space.invite_token = secrets.token_urlsafe(24)
    space.invite_role = invite_role
    space.invite_sent_at = utcnow_naive()
    space.invite_send_count += 1
    session.add(space)
    await session.commit()
    await session.refresh(space)
    return space, email not in _declined(space)


async def space_by_token(token: str, session: AsyncSession) -> Space:
    result = await session.exec(select(Space).where(Space.invite_token == token))
    space = result.first()
    if space is None or not space.invite_email:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "error.invite_not_found")
    sent = space.invite_sent_at
    if sent is not None and utcnow_naive() - sent > timedelta(days=INVITE_TTL_DAYS):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "error.invite_not_found")
    return space


async def inviter_of(space: Space, session: AsyncSession) -> User | None:
    members = await members_of(space.id, session)
    return members[0] if members else None


async def decline_invite(token: str, session: AsyncSession) -> None:
    """She says no. Kill the link, remember the address, change nothing visible."""
    space = await space_by_token(token, session)
    declined = _declined(space)
    declined.add(space.invite_email.lower())
    space.declined_emails = ",".join(sorted(declined))
    space.invite_token = None
    session.add(space)
    await session.commit()


async def accept_invite(
    token: str,
    user: User,
    keep: str | None,
    session: AsyncSession,
) -> None:
    """Join the inviter's space.

    ``keep`` (``"both"`` | ``"mine"``) only matters when she joins and both
    spaces hold period dates. ``"theirs"``, sent by older apps, used to erase
    hers: it now puts both together.
    """
    target = await space_by_token(token, session)
    if user.email.lower() != (target.invite_email or "").lower():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.invite_wrong_account")
    if user.space_id == target.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "error.already_member")

    old: Space | None = None
    if user.space_id is not None:
        old = await session.get(Space, user.space_id)
    if old is not None and await _others(old.id, user.id, session):
        raise HTTPException(status.HTTP_409_CONFLICT, "error.already_in_couple")

    role = target.invite_role
    if role == "menstruating":
        if old is not None:
            needs_choice = (await _histories(old.id, target.id, session)).needs_choice
            if needs_choice and keep not in ("both", "theirs", "mine"):
                raise HTTPException(status.HTTP_409_CONFLICT, "error.history_choice_required")
            if needs_choice and keep == "mine":
                await _swap_history(old.id, target.id, session)
                old.owner_user_id = None
                session.add(old)
                await session.flush()
                await recalculate_cycles(old.id, session, user.id)  # counted in her settings
                target.import_candidate_space_id = old.id
                old = None  # his dates, set aside
            else:
                await _merge_history(old.id, target.id, target.id, session)
        _grant(target, user)
    else:
        # She invited him: her history is authoritative. His own, if any, is
        # set aside until she decides whether to import it.
        if old is not None and await _has_history(old.id, session):
            if target.import_candidate_space_id is not None:
                stale = await session.get(Space, target.import_candidate_space_id)
                if stale is not None:
                    await _delete_space(stale, session)
            target.import_candidate_space_id = old.id
            old = None  # keep it

    await _move_journal(user.id, target.id, session)
    user.space_id = target.id
    if user.role != role:
        # The nickname and pronouns described someone else (from the other role).
        user.partner_nickname = None
        user.partner_pronouns = "elle"
    user.role = role
    _clear_invite(target)
    target.invite_send_count = 0
    session.add(user)
    session.add(target)
    if old is not None:
        await _delete_space(old, session)
    await session.flush()
    await recalculate_cycles(target.id, session, user.id)
    await session.commit()


async def resolve_import(member: Member, action: str, session: AsyncSession) -> None:
    """Owner decides on the history her partner brought along."""
    if not member.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.owner_only")
    space = member.space
    if space.import_candidate_space_id is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "error.nothing_to_import")
    candidate = await session.get(Space, space.import_candidate_space_id)
    if action == "import" and candidate is not None:
        await _merge_history(space.id, candidate.id, space.id, session)
    elif action != "discard":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "error.invalid_action")
    if candidate is not None:
        await _delete_space(candidate, session)
    space.import_candidate_space_id = None
    session.add(space)
    await session.flush()
    await recalculate_cycles(space.id, session, member.user.id)
    await session.commit()


async def import_candidate_cycles(space: Space, session: AsyncSession) -> int | None:
    if space.import_candidate_space_id is None:
        return None
    return await _count_cycles(space.import_candidate_space_id, session)


# ---------------------------------------------------------------------------
# Leaving / removal / deletion
# ---------------------------------------------------------------------------


async def detach_observer(observer: User, session: AsyncSession) -> Space:
    """Remove an observer from his current space (revoked or leaving).

    His shared observations stay in her space; his private notes written in
    it are wiped; his pre-couple journal (never shared) leaves with him.
    He lands in a fresh, empty, pending space and his calendar feed stops.
    """
    fresh = _new_space(observer)
    session.add(fresh)
    rows = await _rows(
        JournalEntry, session,
        JournalEntry.user_id == observer.id,
        JournalEntry.space_id == observer.space_id,
    )
    for entry in rows:
        # His shared observations stay with her; his personal notes go.
        entry.private_note = None
        session.add(entry)
    left = await session.get(Space, observer.space_id)
    if left is not None:
        left.partner_feed_allowed = False  # her choice was about this partner
        session.add(left)
    observer.space_id = fresh.id
    observer.calendar_feed_enabled = False
    observer.calendar_feed_token = None
    session.add(observer)
    await session.commit()
    return fresh


async def remove_member(member: Member, target_id: uuid.UUID, session: AsyncSession) -> None:
    if not member.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.owner_only")
    target = await session.get(User, target_id)
    if target is None or target.space_id != member.space.id or target.id == member.user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "error.member_not_found")
    fresh = await detach_observer(target, session)
    # She revoked him: his invitations to her must never reach her again
    # (silently, like a refusal) — no harassment by re-invite.
    fresh.declined_emails = member.user.email.lower()
    session.add(fresh)
    await session.commit()


async def leave_space(member: Member, session: AsyncSession) -> None:
    if member.is_owner:
        raise HTTPException(status.HTTP_409_CONFLICT, "error.owner_cannot_leave")
    await detach_observer(member.user, session)


async def delete_user_and_data(user: User, session: AsyncSession) -> None:
    """GDPR deletion, couple-aware.

    - Owner: the whole space goes (cycle history, every journal in it); other
      members are moved to fresh empty spaces.
    - Observer: his journal goes; the cycle history stays with her (events he
      authored are re-attributed to her). If nobody else is in the space, it
      is deleted entirely.
    """
    from app.services.wellbeing import erase as erase_wellbeing

    space = await session.get(Space, user.space_id) if user.space_id else None
    others = await _others(space.id, user.id, session) if space is not None else []

    await _delete_rows(JournalEntry, session, JournalEntry.user_id == user.id)
    await erase_wellbeing(user, session, with_pref=True)

    if space is not None:
        if space.owner_user_id == user.id or not others:
            for other in others:
                await detach_observer(other, session)
            await _delete_rows(JournalEntry, session, JournalEntry.space_id == space.id)
            if space.import_candidate_space_id is not None:
                candidate = await session.get(Space, space.import_candidate_space_id)
                if candidate is not None:
                    await _delete_space(candidate, session)
            await _delete_space(space, session)
        else:
            heir = others[0].id
            for model in (Event, Cycle):
                for row in await _rows(model, session, model.space_id == space.id, model.user_id == user.id):
                    row.user_id = heir
                    session.add(row)
            _clear_invite(space)
            session.add(space)

    # Legacy rows without a space (shouldn't exist after the backfill).
    for model in (Event, Cycle):
        await _delete_rows(model, session, model.user_id == user.id, model.space_id.is_(None))  # type: ignore[union-attr]


# ---------------------------------------------------------------------------
# One-time migration of pre-couple accounts
# ---------------------------------------------------------------------------


def _privatize_free_text(entry: JournalEntry) -> None:
    """Pre-couple note: its free text was written for oneself, so it moves to
    the personal note (never shared). Pastilles and helped / not helped stay
    and become shared like any note."""
    text = (entry.free_text or "").strip()
    if text:
        mine = (entry.private_note or "").strip()
        entry.private_note = f"{text}\n\n{mine}" if mine else text
    entry.free_text = None
    entry.legacy_private = False


async def backfill_spaces(session: AsyncSession) -> int:
    """Give every pre-couple account a space (idempotent).

    Existing accounts were all partners using the app alone: they become
    pending observers without any deadline (never locked); the free text of their
    journal moves to the personal note (see ``_privatize_free_text``).
    """
    result = await session.exec(select(User).where(User.space_id.is_(None)))  # type: ignore[union-attr]
    users = list(result.all())
    for user in users:
        space = _new_space(user)
        # Accounts from before the couple mode are never locked: no deadline,
        # they can invite their partner whenever they like.
        space.grace_until = None
        session.add(space)
        user.space_id = space.id
        if user.role is None:
            user.role = "observer"
        session.add(user)
        for model in (Event, Cycle):
            for row in await _rows(model, session, model.user_id == user.id, model.space_id.is_(None)):  # type: ignore[union-attr]
                row.space_id = space.id
                session.add(row)
        for entry in await _rows(
            JournalEntry, session, JournalEntry.user_id == user.id, JournalEntry.space_id.is_(None)  # type: ignore[union-attr]
        ):
            entry.space_id = space.id
            _privatize_free_text(entry)
            session.add(entry)
    await session.commit()
    return len(users)


async def release_legacy_journal(session: AsyncSession) -> int:
    """One-off (idempotent), run at startup before any request: notes flagged
    ``legacy_private`` by the first couple-mode release follow the common rule
    — free text to the personal note, the rest shared. Afterwards nothing
    reads the flag any more."""
    entries = (await session.exec(select(JournalEntry).where(JournalEntry.legacy_private == True))).all()  # noqa: E712
    for entry in entries:
        _privatize_free_text(entry)
        session.add(entry)
    await session.commit()
    return len(entries)


# ---------------------------------------------------------------------------
# Export (owner only)
# ---------------------------------------------------------------------------


async def export_space(member: Member, session: AsyncSession) -> dict:
    """Her data: cycle history, her journal (with her private notes) and her
    partner's shared observations — never his private notes."""
    if not member.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.owner_only")
    sid, me = member.space.id, member.user.id
    events = (await session.exec(select(Event).where(Event.space_id == sid).order_by(Event.event_date))).all()
    cycles = (await session.exec(select(Cycle).where(Cycle.space_id == sid).order_by(Cycle.start_date))).all()
    entries = (
        await session.exec(select(JournalEntry).where(JournalEntry.space_id == sid).order_by(JournalEntry.entry_date))
    ).all()
    journal = []
    for e in entries:
        mine = e.user_id == me
        journal.append({
            "date": e.entry_date.isoformat(),
            "author": "me" if mine else "partner",
            "pastilles": e.pastilles_json,
            "free_text": e.free_text,
            "helpful": e.helpful,
            "not_helpful": e.not_helpful,
            **({"private_note": e.private_note} if mine else {}),
        })
    return {
        "events": [
            {"type": e.event_type, "date": e.event_date.isoformat(), "metadata": e.metadata_json}
            for e in events
        ],
        "cycles": [
            {
                "start": c.start_date.isoformat(),
                "end": c.end_date.isoformat() if c.end_date else None,
                "length": c.cycle_length,
                "period_duration": c.period_duration,
                "source": c.source,
            }
            for c in cycles
        ],
        "journal": journal,
    }

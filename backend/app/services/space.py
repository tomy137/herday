# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space logic: membership, consent lock, invitations, merging.

Rules (see the « mode couple » plan):
- A space belongs to the menstruating person (``owner_user_id``).
- An observer may start alone; the space stays ``pending`` until she accepts.
  After ``grace_until`` a pending observer is locked out of the cycle data.
- A declined invitation is never exposed: the space just stays pending.
- When two people who each had a space join, there is ONE space in the end,
  owned by her. Journals follow their author. If both spaces hold cycle
  history, SHE chooses which one to keep (no automatic merge).
"""

import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta

from fastapi import HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.cycle import Cycle
from app.models.event import Event
from app.models.journal import JournalEntry
from app.models.space import GRACE_DAYS, INVITE_TTL_DAYS, MAX_INVITES, Space, utcnow_naive
from app.models.user import User
from app.services.auth import is_demo_email
from app.services.cycle_engine import recalculate_cycles

ROLES = ("menstruating", "observer")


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


async def members_of(space_id: uuid.UUID, session: AsyncSession) -> list[User]:
    result = await session.exec(select(User).where(User.space_id == space_id))
    return list(result.all())


async def _has_history(space_id: uuid.UUID, session: AsyncSession) -> bool:
    result = await session.exec(
        select(Event.id).where(Event.space_id == space_id).limit(1)
    )
    return result.first() is not None


async def _count_cycles(space_id: uuid.UUID, session: AsyncSession) -> int:
    result = await session.exec(
        select(Cycle.id).where(Cycle.space_id == space_id, Cycle.source == "confirmed")
    )
    return len(result.all())


async def _delete_history(space_id: uuid.UUID, session: AsyncSession) -> None:
    for model in (Event, Cycle):
        rows = await session.exec(select(model).where(model.space_id == space_id))
        for row in rows.all():
            await session.delete(row)
    await session.flush()


async def _move_history(src: uuid.UUID, dst: uuid.UUID, session: AsyncSession) -> None:
    rows = await session.exec(select(Event).where(Event.space_id == src))
    for ev in rows.all():
        ev.space_id = dst
        session.add(ev)
    cycles = await session.exec(select(Cycle).where(Cycle.space_id == src))
    for c in cycles.all():
        await session.delete(c)
    await session.flush()


async def _move_journal(user_id: uuid.UUID, dst: uuid.UUID, session: AsyncSession) -> None:
    rows = await session.exec(select(JournalEntry).where(JournalEntry.user_id == user_id))
    for entry in rows.all():
        entry.space_id = dst
        session.add(entry)
    await session.flush()


async def _delete_space(space: Space, session: AsyncSession) -> None:
    await _delete_history(space.id, session)
    await session.delete(space)
    await session.flush()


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
    others = [u for u in await members_of(member.space.id, session) if u.id != member.user.id]
    if others:
        raise HTTPException(status.HTTP_409_CONFLICT, "error.role_already_set")

    space = member.space
    member.user.role = role
    if role == "menstruating":
        space.owner_user_id = member.user.id
        space.consent_status = "granted"
        space.consented_at = utcnow_naive()
        space.grace_until = None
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

    if space.invite_send_count >= MAX_INVITES:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "error.invite_limit")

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

    ``keep`` (``"theirs"`` | ``"mine"``) only matters when she joins and both
    spaces hold cycle history: she decides which history survives.
    """
    target = await space_by_token(token, session)
    if user.email.lower() != (target.invite_email or "").lower():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.invite_wrong_account")
    if user.space_id == target.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "error.already_member")

    old: Space | None = None
    if user.space_id is not None:
        old = await session.get(Space, user.space_id)
    if old is not None:
        others = [u for u in await members_of(old.id, session) if u.id != user.id]
        if others:
            raise HTTPException(status.HTTP_409_CONFLICT, "error.already_in_couple")

    role = target.invite_role
    if role == "menstruating":
        if old is not None and await _has_history(old.id, session):
            if await _has_history(target.id, session):
                if keep not in ("theirs", "mine"):
                    raise HTTPException(status.HTTP_409_CONFLICT, "error.history_choice_required")
                if keep == "mine":
                    await _delete_history(target.id, session)
                    await _move_history(old.id, target.id, session)
            else:
                await _move_history(old.id, target.id, session)
        target.owner_user_id = user.id
        target.consent_status = "granted"
        target.consented_at = utcnow_naive()
        target.grace_until = None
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
        await _delete_history(space.id, session)
        await _move_history(candidate.id, space.id, session)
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


async def detach_observer(observer: User, session: AsyncSession) -> None:
    """Remove an observer from his current space (revoked or leaving).

    His shared observations stay in her space; his private notes written in
    it are wiped; his pre-couple journal (never shared) leaves with him.
    He lands in a fresh, empty, pending space and his calendar feed stops.
    """
    fresh = _new_space(observer)
    session.add(fresh)
    rows = await session.exec(
        select(JournalEntry).where(
            JournalEntry.user_id == observer.id,
            JournalEntry.space_id == observer.space_id,
        )
    )
    for entry in rows.all():
        if entry.legacy_private:
            # His pre-couple journal was never shared: it leaves with him.
            entry.space_id = fresh.id
        else:
            entry.private_note = None
        session.add(entry)
    observer.space_id = fresh.id
    observer.calendar_feed_enabled = False
    observer.calendar_feed_token = None
    session.add(observer)
    await session.commit()


async def remove_member(member: Member, target_id: uuid.UUID, session: AsyncSession) -> None:
    if not member.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "error.owner_only")
    target = await session.get(User, target_id)
    if target is None or target.space_id != member.space.id or target.id == member.user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "error.member_not_found")
    await detach_observer(target, session)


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
    space = await session.get(Space, user.space_id) if user.space_id else None
    others = (
        [u for u in await members_of(space.id, session) if u.id != user.id]
        if space is not None
        else []
    )

    rows = await session.exec(select(JournalEntry).where(JournalEntry.user_id == user.id))
    for entry in rows.all():
        await session.delete(entry)

    from app.services.wellbeing import erase as erase_wellbeing

    await erase_wellbeing(user, session)

    if space is not None:
        is_owner = space.owner_user_id == user.id
        if is_owner or not others:
            for other in others:
                await detach_observer(other, session)
            entries = await session.exec(select(JournalEntry).where(JournalEntry.space_id == space.id))
            for entry in entries.all():
                await session.delete(entry)
            if space.import_candidate_space_id is not None:
                candidate = await session.get(Space, space.import_candidate_space_id)
                if candidate is not None:
                    await _delete_space(candidate, session)
            await _delete_space(space, session)
        else:
            heir = others[0].id
            for model in (Event, Cycle):
                authored = await session.exec(
                    select(model).where(model.space_id == space.id, model.user_id == user.id)
                )
                for row in authored.all():
                    row.user_id = heir
                    session.add(row)
            _clear_invite(space)
            session.add(space)

    # Legacy rows without a space (shouldn't exist after the backfill).
    for model in (Event, Cycle):
        leftovers = await session.exec(
            select(model).where(model.user_id == user.id, model.space_id.is_(None))  # type: ignore[union-attr]
        )
        for row in leftovers.all():
            await session.delete(row)


# ---------------------------------------------------------------------------
# One-time migration of pre-couple accounts
# ---------------------------------------------------------------------------


async def backfill_spaces(session: AsyncSession) -> int:
    """Give every pre-couple account a space (idempotent).

    Existing accounts were all partners using the app alone: they become
    pending observers with a fresh 7-day grace, and their journal — written
    when it was private — is flagged ``legacy_private`` so it never surfaces.
    """
    result = await session.exec(select(User).where(User.space_id.is_(None)))  # type: ignore[union-attr]
    users = list(result.all())
    for user in users:
        space = _new_space(user)
        session.add(space)
        user.space_id = space.id
        if user.role is None:
            user.role = "observer"
        session.add(user)
        for model in (Event, Cycle):
            rows = await session.exec(
                select(model).where(model.user_id == user.id, model.space_id.is_(None))  # type: ignore[union-attr]
            )
            for row in rows.all():
                row.space_id = space.id
                session.add(row)
        entries = await session.exec(
            select(JournalEntry).where(
                JournalEntry.user_id == user.id,
                JournalEntry.space_id.is_(None),  # type: ignore[union-attr]
            )
        )
        for entry in entries.all():
            entry.space_id = space.id
            entry.legacy_private = True
            session.add(entry)
    await session.commit()
    return len(users)

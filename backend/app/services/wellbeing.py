# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check-in logic: rhythm, order of the questions, encryption, history.

The questions are the 23 situations of the violentomètre, asked one at a time,
in its order, answered yes or no. Their wording lives in the app
(``constants/violentometre.ts``); the server knows their number and zone.
"""

import base64
import hashlib
import json
from datetime import timedelta

from cryptography.fernet import Fernet, InvalidToken
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import settings
from app.models.space import utcnow_naive
from app.models.user import User
from app.models.wellbeing import WellbeingCheck, WellbeingPref

# Answers of app builds that predate the one-by-one questions.
LEVELS = ("vert", "orange", "rouge")
ITEMS = 23
# Zones, same split as the app: 1-5 healthy signs, 6-15 warning signs, then danger.
LAST_GREEN = 5
LAST_ORANGE = 15
# Worrying answers that, together, deserve the help page. Our choice, not a
# clinical threshold: the violentomètre is an awareness tool, not a test.
ALERT_COUNT = 3
# Rhythm: one question a week (the whole list in about 5 months, then again
# from the first); « plus tard » asks again in 3 days; a new
# account is first asked after a few days of use, not on day one.
EVERY = timedelta(days=7)
SNOOZE = timedelta(days=3)
FIRST_AFTER = timedelta(days=3)
NOTE_MAX = 1000


def _fernet() -> Fernet:
    """Key from WELLBEING_KEY, else derived from SECRET_KEY.

    Protects the answers in a leaked database file or backup (the key lives in
    the server environment, not in the DB). It does not protect against the
    server operator — the app says so honestly.
    """
    raw = getattr(settings, "WELLBEING_KEY", "") or ""
    if raw:
        return Fernet(raw.encode())
    digest = hashlib.sha256(f"herdays-wellbeing:{settings.SECRET_KEY}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt(payload: dict) -> str:
    return _fernet().encrypt(json.dumps(payload).encode()).decode()


def decrypt(token: str) -> dict | None:
    try:
        return json.loads(_fernet().decrypt(token.encode()))
    except (InvalidToken, ValueError):
        return None


async def get_pref(user: User, session: AsyncSession) -> WellbeingPref:
    pref = await session.get(WellbeingPref, user.id)
    if pref is None:
        pref = WellbeingPref(user_id=user.id)
        session.add(pref)
        await session.flush()
    return pref


async def is_due(user: User, session: AsyncSession) -> bool:
    pref = await get_pref(user, session)
    if not pref.enabled:
        return False
    now = utcnow_naive()
    if pref.next_at is None:
        created = user.created_at.replace(tzinfo=None) if user.created_at else now
        return now - created >= FIRST_AFTER
    return now >= pref.next_at


async def next_item(user: User, session: AsyncSession) -> int:
    """Number (1-23) of the question to ask: the one after the last answered.

    Read from the encrypted answers, so her progress isn't stored in clear.
    """
    for data in await history(user, session):
        if data["item"] is not None:
            return data["item"] % ITEMS + 1
    return 1


def is_worrying(item: int, yes: bool) -> bool:
    """« Non » to a healthy sign, « oui » to any other situation."""
    return not yes if item <= LAST_GREEN else yes


async def needs_help(user: User, session: AsyncSession) -> bool:
    """Whether her answers add up to an alert, shown to her and nobody else.

    Never after a reassuring answer. Otherwise: one danger situation, or
    ``ALERT_COUNT`` worrying ones, counting the latest answer to each question.
    """
    latest: dict[int, bool] = {}
    last_worrying = None
    for data in await history(user, session):  # newest first
        item, yes = data["item"], data["yes"]
        if item is None or yes is None:
            continue
        if last_worrying is None:
            last_worrying = is_worrying(item, yes)
        latest.setdefault(item, yes)
    if not last_worrying:
        return False
    worrying = [i for i, yes in latest.items() if is_worrying(i, yes)]
    return any(i > LAST_ORANGE for i in worrying) or len(worrying) >= ALERT_COUNT


async def answer(user: User, payload: dict | None, session: AsyncSession) -> None:
    """Store an answer; ``None`` is « plus tard » (same question again later)."""
    pref = await get_pref(user, session)
    now = utcnow_naive()
    if payload is None:
        pref.next_at = now + SNOOZE
    else:
        session.add(WellbeingCheck(user_id=user.id, payload_enc=encrypt(payload)))
        pref.next_at = now + EVERY
    session.add(pref)
    await session.commit()


async def history(user: User, session: AsyncSession) -> list[dict]:
    """Her decrypted answers, newest first. Server side only: no route returns them."""
    rows = await session.exec(
        select(WellbeingCheck)
        .where(WellbeingCheck.user_id == user.id)
        .order_by(WellbeingCheck.created_at.desc())  # type: ignore[union-attr]
    )
    out = []
    for row in rows.all():
        data = decrypt(row.payload_enc)
        if data is None:
            continue
        out.append({"date": row.created_at, **{k: data.get(k) for k in ("item", "yes", "level", "note")}})
    return out


async def erase(user: User, session: AsyncSession, with_pref: bool = False) -> None:
    """Erase her answers. Her on/off choice and the rhythm stay as they are,
    unless ``with_pref`` (account deletion)."""
    rows = await session.exec(select(WellbeingCheck).where(WellbeingCheck.user_id == user.id))
    for row in rows.all():
        await session.delete(row)
    if with_pref:
        pref = await session.get(WellbeingPref, user.id)
        if pref is not None:
            await session.delete(pref)
    await session.flush()

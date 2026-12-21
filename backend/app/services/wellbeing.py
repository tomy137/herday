# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check-in logic: rhythm and order of the questions.

The questions are the 23 situations of the violentomètre, asked one at a time,
in its order, answered yes or no. Their wording and zones live in the app
(``constants/violentometre.ts``); the server only knows their number.

Her answers are never stored: someone holding her phone must not be able to read
them. Only the number of the last question asked is kept, to know which is next.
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

ITEMS = 23
# Rhythm: one question a week (the whole list in about 5 months, then again
# from the first); « plus tard » asks again in 3 days; a new
# account is first asked after a few days of use, not on day one.
EVERY = timedelta(days=7)
SNOOZE = timedelta(days=3)
FIRST_AFTER = timedelta(days=3)


def _fernet() -> Fernet:
    """Key from WELLBEING_KEY, else derived from SECRET_KEY.

    Keeps her progress out of a leaked database file or backup (the key lives
    in the server environment, not in the DB).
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


async def _rows(user: User, session: AsyncSession) -> list[WellbeingCheck]:
    rows = await session.exec(
        select(WellbeingCheck)
        .where(WellbeingCheck.user_id == user.id)
        .order_by(WellbeingCheck.created_at.desc())  # type: ignore[union-attr]
    )
    return list(rows.all())


async def next_item(user: User, session: AsyncSession) -> int:
    """Number (1-23) of the question to ask: the one after the last answered."""
    for row in await _rows(user, session):
        item = (decrypt(row.payload_enc) or {}).get("item")
        if item is not None:
            return item % ITEMS + 1
    return 1


async def answer(user: User, item: int | None, session: AsyncSession) -> None:
    """Question ``item`` was answered: remember its number, nothing else.
    ``None`` is « plus tard » (same question again later)."""
    pref = await get_pref(user, session)
    now = utcnow_naive()
    if item is None:
        pref.next_at = now + SNOOZE
    else:
        await erase(user, session)
        session.add(WellbeingCheck(user_id=user.id, payload_enc=encrypt({"item": item})))
        pref.next_at = now + EVERY
    session.add(pref)
    await session.commit()


async def forget_answers(session: AsyncSession) -> int:
    """Erase the answers stored by earlier versions (idempotent, run at startup).

    Each person keeps only the number of her last question.
    """
    seen: set = set()
    erased = 0
    rows = await session.exec(select(WellbeingCheck).order_by(WellbeingCheck.created_at.desc()))  # type: ignore[union-attr]
    for row in rows.all():
        data = decrypt(row.payload_enc) or {}
        item = data.get("item")
        if item is None or row.user_id in seen:
            await session.delete(row)
            erased += 1
            continue
        seen.add(row.user_id)
        if set(data) != {"item"}:
            row.payload_enc = encrypt({"item": item})
            session.add(row)
            erased += 1
    await session.commit()
    return erased


async def erase(user: User, session: AsyncSession, with_pref: bool = False) -> None:
    """Forget her progress; ``with_pref`` also drops her settings (account deletion)."""
    for row in await _rows(user, session):
        await session.delete(row)
    if with_pref:
        pref = await session.get(WellbeingPref, user.id)
        if pref is not None:
            await session.delete(pref)
    await session.flush()

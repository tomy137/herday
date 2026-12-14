# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check-in logic: rhythm, encryption, history."""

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

LEVELS = ("vert", "orange", "rouge")
# Rhythm: about every 4 weeks; « plus tard » asks again in 3 days; a new
# account is first asked after a few days of use, not on day one.
EVERY = timedelta(days=28)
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


async def answer(user: User, level: str | None, note: str | None, session: AsyncSession) -> None:
    pref = await get_pref(user, session)
    now = utcnow_naive()
    if level is None:  # « Plus tard »
        pref.next_at = now + SNOOZE
    else:
        session.add(WellbeingCheck(user_id=user.id, payload_enc=encrypt({"level": level, "note": note})))
        pref.next_at = now + EVERY
    session.add(pref)
    await session.commit()


async def history(user: User, session: AsyncSession) -> list[dict]:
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
        out.append({"date": row.created_at, "level": data.get("level"), "note": data.get("note")})
    return out


async def erase(user: User, session: AsyncSession) -> None:
    rows = await session.exec(select(WellbeingCheck).where(WellbeingCheck.user_id == user.id))
    for row in rows.all():
        await session.delete(row)
    pref = await session.get(WellbeingPref, user.id)
    if pref is not None:
        await session.delete(pref)
    await session.flush()

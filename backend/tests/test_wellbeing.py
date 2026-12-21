# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check-in: hers only, answers never kept, invisible to the partner."""

from datetime import timedelta

from sqlmodel import select

from app.models.space import utcnow_naive
from app.models.wellbeing import WellbeingCheck, WellbeingPref
from app.services.wellbeing import decrypt, encrypt, forget_answers, next_item
from tests.couple import couple as _couple


async def test_partner_cannot_detect_feature(world, session):
    _marie, tom = await _couple(world, session)
    c = world.as_(tom)
    for method, path in (("get", "/api/wellbeing/due"), ("post", "/api/wellbeing"),
                         ("get", "/api/wellbeing/prefs")):
        r = await getattr(c, method)(path, **({"json": {"item": 1, "yes": True}} if method == "post" else {}))
        assert r.status_code == 404, path
        assert r.json() == {"detail": "Not Found"}  # same as an unknown route


async def test_answer_is_never_stored(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    for item, yes in ((1, True), (2, False)):
        assert (await c.post("/api/wellbeing", json={"item": item, "yes": yes})).status_code == 204
    row = (await session.exec(select(WellbeingCheck))).one()
    assert decrypt(row.payload_enc) == {"item": 2}
    assert (await c.get("/api/wellbeing/history")).status_code == 404


async def test_answers_of_earlier_versions_are_erased(world, session):
    marie, tom = await _couple(world, session)
    now = utcnow_naive()
    for days, user, data in (
        (9, marie, {"level": "rouge", "note": "MOT-PRIVE"}),
        (8, marie, {"item": 1, "yes": True, "note": None}),
        (1, marie, {"item": 2, "yes": True, "note": None}),
        (1, tom, {"level": "vert", "note": None}),
    ):
        session.add(WellbeingCheck(user_id=user.id, payload_enc=encrypt(data), created_at=now - timedelta(days=days)))
    await session.commit()
    assert await forget_answers(session) == 4
    row = (await session.exec(select(WellbeingCheck))).one()
    assert row.user_id == marie.id and decrypt(row.payload_enc) == {"item": 2}
    assert await forget_answers(session) == 0  # idempotent
    assert await next_item(marie, session) == 3


async def test_rhythm(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    # New account: not asked on day one.
    assert (await c.get("/api/wellbeing/due")).json()["due"] is False
    marie.created_at = utcnow_naive() - timedelta(days=4)
    session.add(marie)
    await session.commit()
    assert (await c.get("/api/wellbeing/due")).json()["due"] is True
    # « Plus tard » snoozes, nothing stored.
    await c.post("/api/wellbeing", json={"item": 1, "yes": None})
    assert (await c.get("/api/wellbeing/due")).json()["due"] is False
    assert (await session.exec(select(WellbeingCheck))).all() == []
    # Disabled: never due.
    await c.put("/api/wellbeing/prefs", json={"enabled": False})
    assert (await c.get("/api/wellbeing/prefs")).json()["enabled"] is False


async def test_account_deletion(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await c.post("/api/wellbeing", json={"item": 1, "yes": True})
    await c.delete("/api/users/me")
    assert (await session.exec(select(WellbeingCheck))).all() == []
    assert (await session.exec(select(WellbeingPref))).all() == []


async def _make_due(session, user):
    pref = await session.get(WellbeingPref, user.id)
    pref.next_at = utcnow_naive() - timedelta(minutes=1)
    session.add(pref)
    await session.commit()


async def test_questions_in_order_yes_no(world, session):
    marie, _ = await _couple(world, session)
    marie.created_at = utcnow_naive() - timedelta(days=4)
    session.add(marie)
    await session.commit()
    c = world.as_(marie)
    assert (await c.get("/api/wellbeing/due")).json() == {"due": True, "item": 1}

    # « Plus tard »: the same question comes back.
    await c.post("/api/wellbeing", json={"item": 1, "yes": None})
    assert (await c.get("/api/wellbeing/due")).json() == {"due": False, "item": None}
    await _make_due(session, marie)
    assert (await c.get("/api/wellbeing/due")).json()["item"] == 1

    # Answered: next one, a week later; only its number is kept, encrypted.
    await c.post("/api/wellbeing", json={"item": 1, "yes": False})
    pref = await session.get(WellbeingPref, marie.id)
    assert 6 <= (pref.next_at - utcnow_naive()).days <= 7
    row = (await session.exec(select(WellbeingCheck))).one()
    assert "item" not in row.payload_enc
    await _make_due(session, marie)
    assert (await c.get("/api/wellbeing/due")).json()["item"] == 2

    # After the last one, back to the first.
    await c.post("/api/wellbeing", json={"item": 23, "yes": False})
    await _make_due(session, marie)
    assert (await c.get("/api/wellbeing/due")).json()["item"] == 1
    assert (await c.post("/api/wellbeing", json={"item": 24, "yes": True})).status_code == 422

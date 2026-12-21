# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check-in: hers only, encrypted, invisible to the partner."""

from datetime import timedelta

from sqlmodel import select

from app.models.space import utcnow_naive
from app.models.wellbeing import WellbeingCheck, WellbeingPref
from tests.couple import couple as _couple


async def test_partner_cannot_detect_feature(world, session):
    _marie, tom = await _couple(world, session)
    c = world.as_(tom)
    for method, path in (("get", "/api/wellbeing/due"), ("post", "/api/wellbeing"),
                         ("get", "/api/wellbeing/history"), ("get", "/api/wellbeing/prefs")):
        r = await getattr(c, method)(path, **({"json": {"level": "vert"}} if method == "post" else {}))
        assert r.status_code == 404, path
        assert r.json() == {"detail": "Not Found"}  # same as an unknown route


async def test_answer_encrypted_and_history(world, session):
    marie, tom = await _couple(world, session)
    c = world.as_(marie)
    assert (await c.post("/api/wellbeing", json={"level": "orange", "note": "MOT-PRIVE"})).status_code == 204
    row = (await session.exec(select(WellbeingCheck))).one()
    assert "orange" not in row.payload_enc and "MOT-PRIVE" not in row.payload_enc
    hist = (await c.get("/api/wellbeing/history")).json()
    assert hist[0]["level"] == "orange" and hist[0]["note"] == "MOT-PRIVE"
    # Nothing leaks into what Tom can read.
    t = world.as_(tom)
    for path in ("/api/users/me", "/api/space", "/api/journal", "/api/journal/shared",
                 "/api/phases/today", "/api/echoes/current"):
        body = (await t.get(path)).text
        assert "orange" not in body and "MOT-PRIVE" not in body, path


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
    await c.post("/api/wellbeing", json={"level": None})
    assert (await c.get("/api/wellbeing/due")).json()["due"] is False
    assert (await c.get("/api/wellbeing/history")).json() == []
    # Disabled: never due.
    await c.put("/api/wellbeing/prefs", json={"enabled": False})
    assert (await c.get("/api/wellbeing/prefs")).json()["enabled"] is False


async def test_erase_and_account_deletion(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await c.post("/api/wellbeing", json={"level": "vert"})
    await c.put("/api/wellbeing/prefs", json={"enabled": False})
    assert (await c.delete("/api/wellbeing/history")).status_code == 204
    # Erasing answers must not switch the questions back on.
    assert (await c.get("/api/wellbeing/prefs")).json()["enabled"] is False
    assert (await c.get("/api/wellbeing/history")).json() == []
    await c.post("/api/wellbeing", json={"level": "rouge"})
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

    # Answered: next one, a week later, stored encrypted.
    await c.post("/api/wellbeing", json={"item": 1, "yes": False})
    pref = await session.get(WellbeingPref, marie.id)
    assert 6 <= (pref.next_at - utcnow_naive()).days <= 7
    row = (await session.exec(select(WellbeingCheck))).one()
    assert "item" not in row.payload_enc
    await _make_due(session, marie)
    assert (await c.get("/api/wellbeing/due")).json()["item"] == 2
    hist = (await c.get("/api/wellbeing/history")).json()
    assert (hist[0]["item"], hist[0]["yes"], hist[0]["level"]) == (1, False, None)

    # After the last one, back to the first.
    await c.post("/api/wellbeing", json={"item": 23, "yes": False})
    await _make_due(session, marie)
    assert (await c.get("/api/wellbeing/due")).json()["item"] == 1
    assert (await c.post("/api/wellbeing", json={"item": 24, "yes": True})).status_code == 422

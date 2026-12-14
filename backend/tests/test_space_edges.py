# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space: export privacy, leaving, deletion, invitation limits, errors."""

from datetime import date, timedelta

from sqlmodel import select

from app.models.event import Event
from app.models.journal import JournalEntry
from app.models.space import MAX_INVITES, Space
from app.models.user import User
from tests.couple import couple, invite_token, period

TODAY = date.today().isoformat()


async def test_export_is_hers_and_hides_his_private_notes(world, session):
    marie, tom = await couple(world, session)
    await period(world.as_(marie), 10)
    await world.as_(marie).put(f"/api/journal/{TODAY}", json={"free_text": "moi", "private_note": "SECRET-MARIE"})
    await world.as_(tom).put(f"/api/journal/{TODAY}", json={"helpful": "un thé", "private_note": "SECRET-TOM"})
    # His pre-couple journal, never shared.
    session.add(JournalEntry(user_id=tom.id, space_id=marie.space_id, entry_date=date(2025, 1, 1),
                             free_text="ANCIEN-TOM", legacy_private=True))
    await session.commit()

    r = await world.as_(marie).get("/api/space/export")
    assert r.status_code == 200
    body = r.text
    assert "SECRET-MARIE" in body and "un thé" in body
    assert "SECRET-TOM" not in body and "ANCIEN-TOM" not in body
    data = r.json()
    assert len(data["events"]) == 1 and data["cycles"]
    assert {e["author"] for e in data["journal"]} == {"me", "partner"}

    assert (await world.as_(tom).get("/api/space/export")).status_code == 403


async def test_observer_leaves(world, session):
    marie, tom = await couple(world, session)
    await period(world.as_(marie), 10)
    assert (await world.as_(marie).post("/api/space/leave")).json()["detail"] == "error.owner_cannot_leave"

    c = world.as_(tom)
    assert (await c.post("/api/space/leave")).status_code == 204
    await session.refresh(tom)
    assert tom.space_id != marie.space_id
    space = (await c.get("/api/space")).json()
    assert space["consent_status"] == "pending" and len(space["members"]) == 1
    assert (await c.get("/api/events")).json()["items"] == []
    # She keeps her history.
    assert len((await world.as_(marie).get("/api/events")).json()["items"]) == 1


async def test_remove_member_errors(world, session):
    marie, tom = await couple(world, session)
    r = await world.as_(tom).delete(f"/api/space/members/{marie.id}")
    assert r.status_code == 403
    stranger = await world.new_user("x@example.com")
    r = await world.as_(marie).delete(f"/api/space/members/{stranger.id}")
    assert r.status_code == 404
    r = await world.as_(marie).delete(f"/api/space/members/{marie.id}")
    assert r.status_code == 404


async def test_observer_account_deletion_keeps_her_history(world, session):
    marie, tom = await couple(world, session)
    await period(world.as_(tom), 12)  # he records it, she keeps it
    await world.as_(tom).put(f"/api/journal/{TODAY}", json={"helpful": "un thé"})
    assert (await world.as_(tom).delete("/api/users/me")).status_code in (200, 204)

    assert await session.get(User, tom.id) is None
    events = (await session.exec(select(Event).where(Event.space_id == marie.space_id))).all()
    assert len(events) == 1 and events[0].user_id == marie.id
    assert (await session.exec(select(JournalEntry).where(JournalEntry.user_id == tom.id))).all() == []
    me = (await world.as_(marie).get("/api/users/me")).json()
    assert me["is_owner"] and me["consent_status"] == "granted"


async def test_invite_rules(world, session):
    nina = await world.new_user("nina@example.com")
    c = world.as_(nina)
    assert (await c.post("/api/space/invite", json={"email": "a@example.com"})).json()["detail"] == "error.role_required"
    assert (await c.post("/api/space/role", json={"role": "chef"})).status_code == 422

    await c.post("/api/space/role", json={"role": "observer"})
    # Same address again right away: a reminder must wait (no burst of mails).
    assert (await c.post("/api/space/invite", json={"email": "a@example.com"})).status_code == 200
    r = await c.post("/api/space/invite", json={"email": "a@example.com"})
    assert r.status_code == 429 and r.json()["detail"] == "error.resend_too_soon"
    assert (await c.get("/api/space")).json()["invite"]["can_resend"] is False
    # Fixing a typo (another address) is not delayed, up to the daily quota.
    for i in range(1, MAX_INVITES):
        assert (await c.post("/api/space/invite", json={"email": f"a{i}@example.com"})).status_code == 200
    r = await c.post("/api/space/invite", json={"email": "z@example.com"})
    assert r.status_code == 429 and r.json()["detail"] == "error.invite_limit"

    # The limit is per day: typos never block anyone for good.
    space = await session.get(Space, nina.space_id)
    space.invite_sent_at = space.invite_sent_at - timedelta(hours=25)
    session.add(space)
    await session.commit()
    c = world.as_(nina)
    assert (await c.get("/api/space")).json()["invite"]["can_resend"] is True
    assert (await c.post("/api/space/invite", json={"email": "a@example.com"})).status_code == 200
    await session.refresh(space)
    assert space.invite_send_count == 1

    # A complete couple can't invite anyone else, from either side.
    marie, tom = await couple(world, session)
    r = await world.as_(tom).post("/api/space/invite", json={"email": "b@example.com"})
    assert r.json()["detail"] == "error.space_complete"
    r = await world.as_(marie).post("/api/space/invite", json={"email": "b@example.com"})
    assert r.json()["detail"] == "error.space_complete"


async def test_invite_mail_failure_does_not_burn_an_attempt(world, session, monkeypatch):
    async def boom(*_a, **_k):
        raise RuntimeError("smtp down")

    monkeypatch.setattr("app.routers.space.send_space_invite_email", boom)
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    r = await c.post("/api/space/invite", json={"email": "marie@example.com"})
    assert r.status_code == 503
    space = await session.get(Space, tom.space_id)
    await session.refresh(space)
    assert space.invite_send_count == 0


async def test_import_discard_and_errors(world, session):
    marie = await world.new_user("marie@example.com")
    tom = await world.new_user("tom@example.com")
    cm = world.as_(marie)
    await cm.post("/api/space/role", json={"role": "menstruating"})
    assert (await cm.post("/api/space/import", json={"action": "import"})).status_code == 404
    await period(cm, 5)
    ct = world.as_(tom)
    await ct.post("/api/space/role", json={"role": "observer"})
    await period(ct, 40)
    await world.as_(marie).post("/api/space/invite", json={"email": "tom@example.com"})
    await world.as_(tom).post(f"/api/invite/{await invite_token(session, marie)}/accept")

    cm = world.as_(marie)
    assert (await cm.get("/api/space")).json()["import_candidate_cycles"] is not None
    assert (await world.as_(tom).post("/api/space/import", json={"action": "discard"})).status_code == 403
    cm = world.as_(marie)
    assert (await cm.post("/api/space/import", json={"action": "merge"})).status_code == 422
    r = await cm.post("/api/space/import", json={"action": "discard"})
    assert r.status_code == 200 and r.json()["import_candidate_cycles"] is None
    items = (await cm.get("/api/events")).json()["items"]
    assert len(items) == 1  # hers only


async def test_wellbeing_validation(world, session):
    marie, _tom = await couple(world, session)
    c = world.as_(marie)
    assert (await c.post("/api/wellbeing", json={"level": "violet"})).status_code == 422
    assert (await c.post("/api/wellbeing", json={"level": "vert", "note": "x" * 1001})).status_code == 422


async def test_revoked_partner_cannot_mail_her_again(world, session, monkeypatch):
    sent = []

    async def fake_send(to, *_a, **_k):
        sent.append(to)

    monkeypatch.setattr("app.routers.space.send_space_invite_email", fake_send)
    marie, tom = await couple(world, session)
    sent.clear()  # the invitation that formed the couple
    assert (await world.as_(marie).delete(f"/api/space/members/{tom.id}")).status_code == 200
    r = await world.as_(tom).post("/api/space/invite", json={"email": "marie@example.com"})
    assert r.status_code == 200  # looks sent…
    assert "marie@example.com" not in sent  # …but nothing reaches her
    r = await world.as_(tom).post("/api/space/invite", json={"email": "autre@example.com"})
    assert sent == ["autre@example.com"]


async def test_login_code_mail_follows_app_language(client, monkeypatch):
    seen = []

    async def fake(email, token, locale="fr"):
        seen.append(locale)

    monkeypatch.setattr("app.routers.auth.send_magic_link_email", fake)
    cases = (("de-DE", "de"), ("en", "en"), (None, "fr"), ("es", "fr"))
    for i, (sent, expected) in enumerate(cases):
        body = {"email": f"nina{i}@example.com", **({"locale": sent} if sent else {})}
        assert (await client.post("/api/auth/magic-link", json=body)).status_code == 202
        assert seen[-1] == expected

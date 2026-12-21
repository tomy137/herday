# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space: role, invitation, consent lock, merge, removal, migration."""

from datetime import date, timedelta

from sqlmodel import select

from app.models.event import Event
from app.models.journal import JournalEntry
from app.models.space import Space, utcnow_naive
from app.models.user import User
from app.services.space import backfill_spaces
from tests.couple import invite_token as _invite_token
from tests.couple import period as _period


async def test_observer_invites_and_she_accepts(world, session):
    tom = await world.new_user("tom@example.com")
    marie = await world.new_user("marie@example.com")

    c = world.as_(tom)
    r = await c.get("/api/space")
    assert r.json()["role"] is None and r.json()["consent_status"] == "pending"
    assert (await c.post("/api/space/role", json={"role": "observer"})).status_code == 200
    await _period(c, 10)
    r = await c.post("/api/space/invite", json={"email": "Marie@Example.com"})
    assert r.status_code == 200
    assert r.json()["invite"]["email"] == "marie@example.com"
    token = await _invite_token(session, tom)

    info = (await world.client.get(f"/api/invite/{token}")).json()
    assert info == {"inviter_email": "tom@example.com", "invitee_email": "marie@example.com",
                    "invitee_role": "menstruating", "inviter_since": tom.created_at.date().isoformat()}

    c = world.as_(marie)
    assert (await c.post(f"/api/invite/{token}/accept")).status_code == 204
    me = (await c.get("/api/users/me")).json()
    assert me["role"] == "menstruating" and me["is_owner"] and me["consent_status"] == "granted"
    # Same history on both sides.
    assert len((await c.get("/api/events")).json()["items"]) == 1
    c = world.as_(tom)
    assert (await c.get("/api/users/me")).json()["consent_status"] == "granted"
    assert len((await c.get("/api/space")).json()["members"]) == 2


async def test_invite_self_and_wrong_account(world, session):
    tom = await world.new_user("tom@example.com")
    eve = await world.new_user("eve@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    r = await c.post("/api/space/invite", json={"email": "tom@example.com"})
    assert r.json()["detail"] == "error.invite_self"
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    token = await _invite_token(session, tom)
    r = await world.as_(eve).post(f"/api/invite/{token}/accept")
    assert r.status_code == 403


async def test_lock_after_grace(world, session):
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await _period(c, 5)
    assert (await c.get("/api/phases/today")).status_code == 200

    space = await session.get(Space, tom.space_id)
    space.grace_until = utcnow_naive() - timedelta(minutes=1)
    session.add(space)
    await session.commit()

    for path in ("/api/phases/today", "/api/events", "/api/cycles", "/api/journal/today",
                 "/api/echoes/current", "/api/calendar/subscription"):
        r = await c.get(path)
        assert r.status_code == 403, path
        assert r.json()["detail"] == "error.consent_required"
    me = (await c.get("/api/users/me")).json()
    assert me["locked"] is True
    # Space status and re-inviting stay possible.
    assert (await c.get("/api/space")).status_code == 200
    assert (await c.post("/api/space/invite", json={"email": "marie@example.com"})).status_code == 200


async def test_locked_feed_is_empty(world, session):
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await _period(c, 40)
    await _period(c, 12)
    space = await session.get(Space, tom.space_id)
    space.consent_status, space.partner_feed_allowed = "granted", True
    session.add(space)
    await session.commit()
    feed = (await c.post("/api/calendar/subscription/enable")).json()["feed_url"]
    path = "/api/calendar/" + feed.rsplit("/api/calendar/", 1)[1]
    assert "BEGIN:VEVENT" in (await world.client.get(path)).text

    space.consent_status = "pending"
    space.grace_until = utcnow_naive() - timedelta(minutes=1)
    session.add(space)
    await session.commit()
    assert "BEGIN:VEVENT" not in (await world.client.get(path)).text


async def test_decline_is_neutral(world, session):
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    token = await _invite_token(session, tom)

    assert (await world.client.post(f"/api/invite/{token}/decline")).status_code == 204
    assert (await world.client.get(f"/api/invite/{token}")).status_code == 404
    status_after = (await world.as_(tom).get("/api/space")).json()
    assert status_after["consent_status"] == "pending"
    assert status_after["locked"] is False  # grace unchanged: nothing reveals the refusal
    # Re-inviting the same address answers the same, but no e-mail goes out.
    from app.services import space as svc
    from app.services.space import Member
    space = await session.get(Space, tom.space_id)
    space.invite_sent_at = space.invite_sent_at - timedelta(hours=13)  # past the reminder cooldown
    _, send = await svc.create_invite(Member(tom, space), "marie@example.com", session)
    assert send is False


async def test_role_cannot_be_switched(world):
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    r = await c.post("/api/space/role", json={"role": "menstruating"})
    assert r.status_code == 409


async def _two_spaces_with_history(world, session):
    tom = await world.new_user("tom@example.com")
    marie = await world.new_user("marie@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await _period(c, 60)
    await _period(c, 30)
    c = world.as_(marie)
    await c.post("/api/space/role", json={"role": "observer"})  # her test account
    await _period(c, 3)
    c = world.as_(tom)
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    return tom, marie, await _invite_token(session, tom)


async def test_merge_requires_her_informed_choice(world, session):
    _tom, marie, token = await _two_spaces_with_history(world, session)
    marie_old = marie.space_id
    c = world.as_(marie)
    r = await c.post(f"/api/invite/{token}/accept")
    assert r.status_code == 409 and r.json()["detail"] == "error.history_choice_required"
    seen = (await c.get(f"/api/invite/{token}/histories")).json()
    assert seen["yours"]["count"] == 1 and seen["theirs"]["count"] == 2

    assert (await c.post(f"/api/invite/{token}/accept", json={"keep": "both"})).status_code == 204
    dates = [e["event_date"] for e in (await c.get("/api/events")).json()["items"]]
    assert (date.today() - timedelta(days=3)).isoformat() in dates  # hers is always there
    assert len(dates) == seen["yours"]["count"] + seen["added"]
    assert await session.get(Space, marie_old) is None
    me = (await c.get("/api/users/me")).json()
    assert me["role"] == "menstruating" and me["is_owner"]


async def test_merge_keep_mine(world, session):
    tom, marie, token = await _two_spaces_with_history(world, session)
    c = world.as_(marie)
    assert (await c.post(f"/api/invite/{token}/accept", json={"keep": "mine"})).status_code == 204
    items = (await world.as_(tom).get("/api/events")).json()["items"]
    assert [e["event_date"] for e in items] == [(date.today() - timedelta(days=3)).isoformat()]
    # His dates are set aside, not erased: she can still add them.
    c = world.as_(marie)
    assert (await c.get("/api/space")).json()["import_candidate_cycles"] == 2
    assert (await c.post("/api/space/import", json={"action": "import"})).status_code == 200
    assert len((await c.get("/api/events")).json()["items"]) > 1


async def _days(c):
    return sorted(
        (date.today() - date.fromisoformat(e["event_date"])).days
        for e in (await c.get("/api/events")).json()["items"]
    )


async def _join(world, session, hers, his, keep=None):
    tom = await world.new_user("tom@example.com")
    marie = await world.new_user("marie@example.com")
    c = world.as_(marie)
    for d in hers:
        await _period(c, d)
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    for d in his:
        await _period(c, d)
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    token = await _invite_token(session, tom)
    c = world.as_(marie)
    seen = (await c.get(f"/api/invite/{token}/histories")).json()
    r = await c.post(f"/api/invite/{token}/accept", json={"keep": keep} if keep else {})
    return c, r, seen


async def test_merge_keeps_every_period_and_her_date_wins(world, session):
    c, r, seen = await _join(world, session, [219, 45, 18], [301, 274, 218, 192, 158, 131, 105, 76, 45, 17], "both")
    assert r.status_code == 204
    assert seen["added"] == 7
    assert await _days(c) == [18, 45, 76, 105, 131, 158, 192, 219, 274, 301]


async def test_older_apps_no_longer_erase_her_dates(world, session):
    c, r, _ = await _join(world, session, [60], [30], "theirs")
    assert r.status_code == 204 and await _days(c) == [30, 60]


async def test_nothing_to_choose_when_he_adds_nothing(world, session):
    c, r, seen = await _join(world, session, [60, 30], [31])
    assert seen is None and r.status_code == 204
    assert await _days(c) == [30, 60]


async def test_nothing_to_choose_when_she_logged_nothing(world, session):
    c, r, seen = await _join(world, session, [], [60, 30])
    assert seen is None and r.status_code == 204
    assert await _days(c) == [30, 60]


async def test_she_invites_him_with_history_then_imports(world, session):
    marie = await world.new_user("marie@example.com")
    tom = await world.new_user("tom@example.com")
    c = world.as_(marie)
    await c.post("/api/space/role", json={"role": "menstruating"})
    await _period(c, 4)
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await _period(c, 70)
    await _period(c, 40)
    c = world.as_(marie)
    await c.post("/api/space/invite", json={"email": "tom@example.com"})
    token = await _invite_token(session, marie)

    assert (await world.as_(tom).post(f"/api/invite/{token}/accept")).status_code == 204
    st = (await world.as_(marie).get("/api/space")).json()
    assert st["import_candidate_cycles"] == 2
    assert len((await world.client.get("/api/events")).json()["items"]) == 1
    # Tom sees her history, unlocked.
    t = (await world.as_(tom).get("/api/users/me")).json()
    assert t["role"] == "observer" and t["locked"] is False

    r = await world.as_(marie).post("/api/space/import", json={"action": "import"})
    assert r.status_code == 200 and r.json()["import_candidate_cycles"] is None
    assert len((await world.client.get("/api/events")).json()["items"]) == 3  # added to hers


async def test_already_in_couple_refused(world, session):
    _tom, marie, token = await _two_spaces_with_history(world, session)
    await world.as_(marie).post(f"/api/invite/{token}/accept", json={"keep": "theirs"})
    paul = await world.new_user("paul@example.com")
    c = world.as_(paul)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    token2 = await _invite_token(session, paul)
    r = await world.as_(marie).post(f"/api/invite/{token2}/accept")
    assert r.status_code == 409 and r.json()["detail"] == "error.already_in_couple"


async def test_owner_removes_observer(world, session):
    marie = await world.new_user("marie@example.com")
    tom = await world.new_user("tom@example.com")
    c = world.as_(marie)
    await c.post("/api/space/role", json={"role": "menstruating"})
    await _period(c, 4)
    await c.post("/api/space/invite", json={"email": "tom@example.com"})
    token = await _invite_token(session, marie)
    await world.as_(tom).post(f"/api/invite/{token}/accept")
    assert len((await world.as_(tom).get("/api/events")).json()["items"]) == 1

    # Only the owner can remove.
    assert (await world.as_(tom).delete(f"/api/space/members/{marie.id}")).status_code == 403
    r = await world.as_(marie).delete(f"/api/space/members/{tom.id}")
    assert r.status_code == 200 and len(r.json()["members"]) == 1
    await session.refresh(tom)
    assert len((await world.as_(tom).get("/api/events")).json()["items"]) == 0
    assert (await world.client.get("/api/users/me")).json()["consent_status"] == "pending"


async def test_owner_deletion_detaches_observer(world, session):
    marie = await world.new_user("marie@example.com")
    tom = await world.new_user("tom@example.com")
    c = world.as_(marie)
    await c.post("/api/space/role", json={"role": "menstruating"})
    await _period(c, 4)
    await c.post("/api/space/invite", json={"email": "tom@example.com"})
    token = await _invite_token(session, marie)
    await world.as_(tom).post(f"/api/invite/{token}/accept")
    old_space = marie.space_id

    assert (await world.as_(marie).delete("/api/users/me")).status_code == 204
    assert await session.get(Space, old_space) is None
    await session.refresh(tom)
    assert tom.space_id != old_space
    left = (await session.exec(select(Event).where(Event.space_id == old_space))).all()
    assert left == []


async def test_backfill_legacy_accounts(session):
    legacy = User(email="old@example.com")
    session.add(legacy)
    await session.commit()
    session.add(Event(user_id=legacy.id, event_type="period_started", event_date=date(2026, 11, 1)))
    session.add(JournalEntry(user_id=legacy.id, entry_date=date(2026, 11, 2), free_text="privé"))
    await session.commit()

    assert await backfill_spaces(session) == 1
    assert await backfill_spaces(session) == 0  # idempotent
    await session.refresh(legacy)
    assert legacy.role == "observer" and legacy.space_id is not None
    space = await session.get(Space, legacy.space_id)
    assert space.consent_status == "pending"
    assert space.grace_until is None  # existing accounts: no deadline, never locked
    ev = (await session.exec(select(Event).where(Event.user_id == legacy.id))).one()
    assert ev.space_id == legacy.space_id
    entry = (await session.exec(select(JournalEntry).where(JournalEntry.user_id == legacy.id))).one()
    assert entry.space_id == legacy.space_id and entry.legacy_private is False
    assert entry.free_text is None and entry.private_note == "privé"  # free text kept, but personal


async def test_demo_account_never_locked(world, session):
    from app.config import settings
    demo = await world.new_user(settings.DEMO_EMAIL)
    c = world.as_(demo)
    me = (await c.get("/api/users/me")).json()
    assert me["consent_status"] == "granted" and me["locked"] is False


async def test_one_click_accept_creates_account_and_signs_in(world, session):
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "nina@example.com"})
    token = await _invite_token(session, tom)

    world.current = None  # anonymous: only the link
    r = await world.client.post(f"/api/invite/{token}/accept-and-login")
    assert r.status_code == 200 and r.json()["access_token"]
    assert "access_token" in r.cookies
    nina = (await session.exec(select(User).where(User.email == "nina@example.com"))).one()
    assert nina.role == "menstruating" and nina.space_id == tom.space_id
    # Single use.
    assert (await world.client.post(f"/api/invite/{token}/accept-and-login")).status_code == 404


async def test_one_click_history_choice_keeps_link(world, session):
    _tom, _marie, token = await _two_spaces_with_history(world, session)
    world.current = None
    r = await world.client.post(f"/api/invite/{token}/accept-and-login")
    assert r.status_code == 409 and r.json()["detail"] == "error.history_choice_required"
    r = await world.client.post(f"/api/invite/{token}/accept-and-login", json={"keep": "theirs"})
    assert r.status_code == 200


async def test_invite_link_expires(world, session):
    tom = await world.new_user("tom@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "nina@example.com"})
    token = await _invite_token(session, tom)
    space = await session.get(Space, tom.space_id)
    space.invite_sent_at = utcnow_naive() - timedelta(days=15)
    session.add(space)
    await session.commit()
    assert (await world.client.get(f"/api/invite/{token}")).status_code == 404
    assert (await world.client.post(f"/api/invite/{token}/accept-and-login")).status_code == 404


async def test_acceptance_tells_inviter_and_confirms_consent(world, session, monkeypatch):
    sent = []

    async def _send(to, subject, body):
        sent.append((to, subject, body))

    monkeypatch.setattr("app.services.email.settings.SMTP_HOST", "smtp.test")
    monkeypatch.setattr("app.services.email._send", _send)
    tom = await world.new_user("tom@example.com")
    marie = await world.new_user("marie@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    sent.clear()
    token = await _invite_token(session, tom)
    assert (await world.as_(marie).post(f"/api/invite/{token}/accept")).status_code == 204
    assert [to for to, _, _ in sent] == ["tom@example.com", "marie@example.com"]
    assert "marie@example.com a accepté" in sent[0][2]
    assert "Réglages" in sent[1][2]


async def test_acceptance_survives_mail_failure(world, session, monkeypatch):
    async def _boom(*_):
        raise OSError("smtp down")

    tom = await world.new_user("tom@example.com")
    marie = await world.new_user("marie@example.com")
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    token = await _invite_token(session, tom)
    monkeypatch.setattr("app.services.email.settings.SMTP_HOST", "smtp.test")
    monkeypatch.setattr("app.services.email._send", _boom)
    assert (await world.as_(marie).post(f"/api/invite/{token}/accept")).status_code == 204
    assert (await world.client.get("/api/users/me")).json()["consent_status"] == "granted"


async def test_switching_role_forgets_partner_wording(world, session):
    """She used the app as an observer before: « elle / Lou » meant someone else."""
    tom = await world.new_user("tom@example.com")
    marie = await world.new_user("marie@example.com")
    marie.role, marie.partner_nickname, marie.partner_pronouns = "observer", "Lou", "iel"
    session.add(marie)
    await session.commit()
    c = world.as_(tom)
    await c.post("/api/space/role", json={"role": "observer"})
    await c.post("/api/space/invite", json={"email": "marie@example.com"})
    token = await _invite_token(session, tom)
    await world.as_(marie).post(f"/api/invite/{token}/accept")
    me = (await world.client.get("/api/users/me")).json()
    assert me["partner_nickname"] is None and me["partner_pronouns"] == "elle"

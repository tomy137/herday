# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple journal: shared observations, private notes never cross over."""

from datetime import date

from app.models.journal import JournalEntry
from tests.test_space import World, _invite_token, world  # noqa: F401  (fixture)


async def _couple(world, session):
    marie = await world.new_user("marie@example.com")
    tom = await world.new_user("tom@example.com")
    c = world.as_(marie)
    await c.post("/api/space/role", json={"role": "menstruating"})
    await c.post("/api/space/invite", json={"email": "tom@example.com"})
    token = await _invite_token(session, marie)
    await world.as_(tom).post(f"/api/invite/{token}/accept")
    return marie, tom


def _walk(obj, key):
    """True if ``key`` appears anywhere in a JSON structure."""
    if isinstance(obj, dict):
        return key in obj or any(_walk(v, key) for v in obj.values())
    if isinstance(obj, list):
        return any(_walk(v, key) for v in obj)
    return False


async def test_private_notes_never_cross(world, session):
    marie, tom = await _couple(world, session)
    day = date.today().isoformat()
    r = await world.as_(tom).put(f"/api/journal/{day}", json={
        "pastilles": ["fatigue"], "helpful": "un thé", "private_note": "SECRET-TOM"})
    assert r.status_code == 200 and r.json()["private_note"] == "SECRET-TOM"
    await world.as_(marie).put(f"/api/journal/{day}", json={
        "free_text": "journée longue", "private_note": "SECRET-MARIE"})

    # She sees his shared part, never his private note.
    r = (await world.as_(marie).get(f"/api/journal/{day}")).json()
    assert r["private_note"] == "SECRET-MARIE"
    assert r["partner"]["helpful"] == "un thé" and r["partner"]["author_role"] == "observer"
    assert not _walk(r["partner"], "private_note")
    assert "SECRET-TOM" not in str(r)
    shared = (await world.client.get("/api/journal/shared")).json()
    assert shared["total"] == 1 and "SECRET-TOM" not in str(shared)

    # And the other way round.
    r = (await world.as_(tom).get(f"/api/journal/{day}")).json()
    assert r["partner"]["free_text"] == "journée longue"
    assert "SECRET-MARIE" not in str(r)
    assert "SECRET-MARIE" not in str((await world.client.get("/api/journal/shared")).json())
    assert "SECRET-MARIE" not in str((await world.client.get("/api/journal")).json())
    assert "SECRET-MARIE" not in str((await world.client.get("/api/echoes/current")).json())


async def test_legacy_journal_stays_private(world, session):
    marie, tom = await _couple(world, session)
    session.add(JournalEntry(user_id=tom.id, space_id=tom.space_id, entry_date=date(2026, 10, 1),
                             free_text="ANCIEN-PRIVE", legacy_private=True))
    await session.commit()
    c = world.as_(marie)
    assert "ANCIEN-PRIVE" not in str((await c.get("/api/journal/2026-10-01")).json())
    assert (await c.get("/api/journal/shared")).json()["total"] == 0
    # Tom still has it, flagged.
    own = (await world.as_(tom).get("/api/journal/2026-10-01")).json()
    assert own["free_text"] == "ANCIEN-PRIVE" and own["legacy_private"] is True


async def test_removed_observer_private_notes_wiped(world, session):
    marie, tom = await _couple(world, session)
    day = date.today().isoformat()
    await world.as_(tom).put(f"/api/journal/{day}", json={"helpful": "câlin", "private_note": "SECRET"})
    await world.as_(marie).delete(f"/api/space/members/{tom.id}")
    r = (await world.as_(marie).get(f"/api/journal/{day}")).json()
    assert r["partner"]["helpful"] == "câlin"
    from sqlmodel import select
    rows = (await session.exec(select(JournalEntry).where(JournalEntry.user_id == tom.id))).all()
    assert all(e.private_note is None for e in rows)

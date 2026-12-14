# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple journal: shared observations, private notes never cross over."""

from datetime import date

from app.models.journal import JournalEntry
from tests.couple import couple as _couple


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


async def test_pre_couple_notes_free_text_moves_to_personal_note(world, session):
    from app.services.journal import PASTILLE_IDS
    from app.services.space import release_legacy_journal

    marie, tom = await _couple(world, session)
    pid = sorted(PASTILLE_IDS)[0]
    session.add(JournalEntry(user_id=tom.id, space_id=tom.space_id, entry_date=date(2026, 10, 1),
                             pastilles_json=f'["{pid}"]', helpful="un thé", free_text="ANCIEN-MOT",
                             private_note="perso", legacy_private=True))
    await session.commit()
    assert await release_legacy_journal(session) == 1
    assert await release_legacy_journal(session) == 0  # idempotent

    seen = (await world.as_(marie).get("/api/journal/2026-10-01")).json()
    assert pid in str(seen) and "un thé" in str(seen)  # pastilles and helped: shared
    assert "ANCIEN-MOT" not in str(seen) and "perso" not in str(seen)
    own = (await world.as_(tom).get("/api/journal/2026-10-01")).json()
    assert own["free_text"] is None
    assert own["private_note"] == "ANCIEN-MOT\n\nperso" and own["legacy_private"] is False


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

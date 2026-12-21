# SPDX-License-Identifier: AGPL-3.0-or-later
"""Calendar export for the partner: hidden until the owner turns it on."""

from app.models.space import Space
from tests.couple import couple, period

SUB = "/api/calendar/subscription"


async def test_partner_export_is_hers_to_turn_on(world, session):
    marie, tom = await couple(world, session)
    c = world.as_(marie)
    for days in (60, 32, 4):
        await period(c, days)
    hers = (await c.get(SUB)).json()
    assert hers["available"] is True and hers["partner_allowed"] is False
    assert (await c.post(f"{SUB}/enable")).status_code == 200  # her own export needs nothing

    c = world.as_(tom)
    his = (await c.get(SUB)).json()
    assert his["available"] is False and his["partner_allowed"] is None
    assert (await c.post(f"{SUB}/enable")).status_code == 403
    assert (await c.post(f"{SUB}/rotate")).status_code == 403
    assert (await c.put("/api/calendar/partner", json={"allowed": True})).status_code == 403

    r = await world.as_(marie).put("/api/calendar/partner", json={"allowed": True})
    assert r.json()["partner_allowed"] is True
    feed = (await world.as_(tom).post(f"{SUB}/enable")).json()["feed_url"]
    path = "/api/calendar/" + feed.rsplit("/api/calendar/", 1)[1]
    assert "BEGIN:VEVENT" in (await world.client.get(path)).text

    # Turned off: his existing link shows nothing, and the app hides the feature again.
    await world.as_(marie).put("/api/calendar/partner", json={"allowed": False})
    assert "BEGIN:VEVENT" not in (await world.client.get(path)).text
    his = (await world.as_(tom).get(SUB)).json()
    assert his["available"] is False and his["feed_url"] is None


async def test_her_choice_does_not_carry_over_to_another_partner(world, session):
    marie, tom = await couple(world, session)
    await world.as_(marie).put("/api/calendar/partner", json={"allowed": True})
    assert (await world.client.delete(f"/api/space/members/{tom.id}")).status_code < 300
    space = await session.get(Space, marie.space_id)
    await session.refresh(space)
    assert space.partner_feed_allowed is False

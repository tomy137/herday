# SPDX-License-Identifier: AGPL-3.0-or-later
"""Periods logged long after the fact, and predictions based on recent cycles."""

from datetime import date, timedelta

from tests.couple import couple as _couple
from tests.couple import period


def day(ago: int) -> str:
    return (date.today() - timedelta(days=ago)).isoformat()


async def add(c, start_ago: int, end_ago: int | None = None):
    return await c.post("/api/cycles", json={
        "start_date": day(start_ago), "end_date": None if end_ago is None else day(end_ago),
    })


async def test_estimated_cycle_becomes_a_logged_one(world, session):
    marie, tom = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 66)
    await period(c, 10)  # 56 days: one missed log, filled in
    cycles = (await c.get("/api/cycles")).json()
    assert [x["source"] for x in cycles] == ["confirmed", "inferred", "confirmed"]

    # The partner can enter it too, on the real day rather than the estimate.
    r = await add(world.as_(tom), 36, 32)
    assert r.status_code == 201
    cycles = r.json()
    assert [x["source"] for x in cycles] == ["confirmed"] * 3
    assert [x["cycle_length"] for x in cycles[1:]] == [26, 30]
    assert (cycles[1]["period_duration"], cycles[1]["period_known"]) == (5, True)


async def test_add_before_the_whole_history(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 10)
    r = await add(c, 40)
    assert r.status_code == 201
    assert r.json()[1]["cycle_length"] == 30
    assert r.json()[1]["period_known"] is False


async def test_refused_dates(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 10)
    assert (await add(c, 10)).status_code == 409  # already logged
    assert (await add(c, 20)).status_code == 409  # too close
    assert (await add(c, -5)).status_code == 422
    assert (await add(c, 365 * 40)).json()["detail"] == "error.date_too_old"
    assert (await add(c, 60, 61)).status_code == 422
    assert len((await c.get("/api/cycles")).json()) == 1


async def test_predictions_follow_the_last_six_cycles(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    ago = 5
    starts = [ago]
    for length in [32] * 6 + [26] * 8:  # most recent first
        ago += length
        starts.append(ago)
    for s in reversed(starts):
        await period(c, s)
    assert (await c.get("/api/phases/today")).json()["cycle_length"] == 32
    # Finished cycles keep their own length.
    old = day(starts[-1] - 3)
    days = (await c.get("/api/phases/calendar", params={"month": old[:7]})).json()["days"]
    assert next(d for d in days if d["date"] == old)["cycle_length"] == 26


async def test_declared_length_gives_way_to_the_measured_one(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 40)
    await c.post("/api/events", json={
        "event_type": "cycle_length_info", "event_date": day(38), "metadata": {"cycle_length": 28},
    })
    assert (await c.get("/api/phases/today")).json()["cycle_length"] == 28
    await period(c, 7)
    cycles = (await c.get("/api/cycles")).json()
    assert (cycles[1]["cycle_length"], cycles[1]["length_known"]) == (33, True)
    assert (await c.get("/api/phases/today")).json()["cycle_length"] == 33

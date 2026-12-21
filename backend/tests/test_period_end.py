# SPDX-License-Identifier: AGPL-3.0-or-later
"""Last day of the period: presumed until entered, and what it changes."""

from datetime import date, timedelta

from sqlmodel import select

from app.models.event import Event
from tests.couple import couple as _couple
from tests.couple import period


def day(ago: int) -> str:
    return (date.today() - timedelta(days=ago)).isoformat()


async def end(c, start_ago: int, end_ago: int | None):
    body = {"end_date": None if end_ago is None else day(end_ago)}
    return await c.put(f"/api/cycles/{day(start_ago)}/period-end", json=body)


async def phases(c, first_ago: int, count: int) -> list[str]:
    """Phases of consecutive days, read through the calendar."""
    out = []
    for i in range(count):
        d = day(first_ago - i)
        days = (await c.get("/api/phases/calendar", params={"month": d[:7]})).json()["days"]
        out.append(next(x["phase"] for x in days if x["date"] == d))
    return out


async def test_presumed_then_entered_by_either_partner(world, session):
    marie, tom = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 34)
    await period(c, 6)  # today = day 7 of a 28-day cycle
    before = (await c.get("/api/phases/today")).json()
    assert before["phase"] == "post_menstrual"
    assert (before["period_duration"], before["period_known"]) == (5, False)
    assert before["cycle_start"] == day(6)

    # Tom enters: still bleeding today (7 days).
    t = world.as_(tom)
    assert (await end(t, 6, 0)).status_code == 200
    after = (await world.as_(marie).get("/api/phases/today")).json()
    assert after["phase"] == "menstruation"
    assert (after["period_duration"], after["period_known"]) == (7, True)
    # The next period and the cycle length don't move.
    assert after["next_period_in"] == before["next_period_in"]
    assert after["cycle_length"] == before["cycle_length"]


async def test_shorter_period_and_back_to_presumed(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 10)
    assert await phases(c, 10, 6) == ["menstruation"] * 5 + ["post_menstrual"]
    await end(c, 10, 8)
    assert await phases(c, 10, 4) == ["menstruation"] * 3 + ["post_menstrual"]
    # Corrected, not added: one end per period.
    await end(c, 10, 7)
    ends = (await session.exec(select(Event).where(Event.event_type == "period_ended"))).all()
    assert len(ends) == 1
    cycles = (await end(c, 10, None)).json()
    assert (cycles[0]["period_duration"], cycles[0]["period_known"]) == (5, False)


async def test_entered_durations_refine_the_presumed_ones_only(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    for ago in (66, 38, 10):
        await period(c, ago)
    await end(c, 66, 64)  # 3 days
    history = (await end(c, 38, 35)).json()  # 4 days
    assert [(x["period_duration"], x["period_known"]) for x in history] == [(4, False), (4, True), (3, True)]
    assert [(x["cycle_length"], x["length_known"]) for x in history] == [(None, False), (28, True), (28, True)]
    # Each past cycle keeps its own duration.
    assert await phases(c, 66, 4) == ["menstruation"] * 3 + ["post_menstrual"]
    assert await phases(c, 38, 5) == ["menstruation"] * 4 + ["post_menstrual"]


async def test_missed_log_is_flagged_as_estimated(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 66)
    await period(c, 10)  # 56 days: one period was not logged
    history = (await c.get("/api/cycles")).json()
    assert [(x["source"], x["length_known"]) for x in history] == [
        ("confirmed", False), ("inferred", False), ("confirmed", False)]


async def test_rejected_dates(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 30)
    await period(c, 2)
    for start_ago, end_ago, detail in (
        (2, 3, "error.period_end_before_start"),
        (30, 10, "error.period_end_too_late"),
        (2, -3, "error.date_in_future"),
    ):
        r = await end(c, start_ago, end_ago)
        assert (r.status_code, r.json()["detail"]) == (422, detail)
    assert (await end(c, 5, 4)).status_code == 404


async def test_one_day_period_and_moved_start(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 10)
    assert (await end(c, 10, 10)).json()[0]["period_duration"] == 1
    # The start moves after the recorded end: that end no longer means anything.
    start = (await c.get("/api/events")).json()["items"]
    sid = next(e["id"] for e in start if e["event_type"] == "period_started")
    await c.patch(f"/api/events/{sid}", json={"event_date": day(5)})
    cycle = (await c.get("/api/cycles")).json()[0]
    assert (cycle["period_duration"], cycle["period_known"]) == (5, False)


async def test_member_since(world, session):
    marie, tom = await _couple(world, session)
    members = (await world.as_(marie).get("/api/space")).json()["members"]
    assert {m["since"] for m in members} == {tom.created_at.date().isoformat()}


async def move(c, start_ago: int, new_ago: int, end_ago: int | None = None):
    body = {"start_date": day(new_ago), "end_date": None if end_ago is None else day(end_ago)}
    return await c.put(f"/api/cycles/{day(start_ago)}", json=body)


async def test_correct_a_past_start(world, session):
    marie, tom = await _couple(world, session)
    c = world.as_(marie)
    for d in (90, 60, 30):
        await period(c, d)
    await end(c, 60, 56)

    # Either partner, both days at once: the cycles around follow.
    r = await move(world.as_(tom), 60, 62, 57)
    assert r.status_code == 200
    cycles = [x for x in r.json() if x["end_date"]]
    assert [(x["start_date"], x["cycle_length"]) for x in cycles] == [(day(62), 32), (day(90), 28)]
    assert (cycles[0]["period_duration"], cycles[0]["period_known"]) == (6, True)
    ends = (await session.exec(select(Event).where(Event.event_type == "period_ended"))).all()
    assert len(ends) == 1

    # No last day given: back to presumed.
    cycles = (await move(c, 62, 61)).json()
    assert next(x for x in cycles if x["start_date"] == day(61))["period_known"] is False


async def test_correct_a_start_errors(world, session):
    marie, _ = await _couple(world, session)
    c = world.as_(marie)
    await period(c, 60)
    await period(c, 30)
    for args, code, detail in (
        ((30, 45), 409, "error.period_too_close"),
        ((30, -3), 422, "error.date_in_future"),
        ((30, 28, 29), 422, "error.period_end_before_start"),
        ((30, 28, 10), 422, "error.period_end_too_late"),
        ((29, 28), 404, "error.cycle_not_found"),
    ):
        r = await move(c, *args)
        assert (r.status_code, r.json()["detail"]) == (code, detail)
    starts = [e["event_date"] for e in (await c.get("/api/events")).json()["items"]]
    assert sorted(starts) == [day(60), day(30)]  # nothing changed

# SPDX-License-Identifier: AGPL-3.0-or-later
"""PATCH /api/events/{id}: correcting the last period date."""

from datetime import date, timedelta


async def _create(client, d: date):
    r = await client.post("/api/events", json={"event_type": "period_started", "event_date": d.isoformat()})
    assert r.status_code == 201
    return r.json()["id"]


async def test_correct_period_date(client):
    today = date.today()
    eid = await _create(client, today - timedelta(days=3))
    r = await client.patch(f"/api/events/{eid}", json={"event_date": (today - timedelta(days=5)).isoformat()})
    assert r.status_code == 200
    assert r.json()["event_date"] == (today - timedelta(days=5)).isoformat()
    cycles = (await client.get("/api/cycles")).json()
    assert any(c["start_date"] == (today - timedelta(days=5)).isoformat() for c in cycles)


async def test_reject_future_date(client):
    eid = await _create(client, date.today() - timedelta(days=2))
    r = await client.patch(f"/api/events/{eid}", json={"event_date": (date.today() + timedelta(days=5)).isoformat()})
    assert r.status_code == 422
    assert r.json()["detail"] == "error.date_in_future"


async def test_reject_too_close_to_other_period(client):
    today = date.today()
    await _create(client, today - timedelta(days=40))
    eid = await _create(client, today - timedelta(days=10))
    r = await client.patch(f"/api/events/{eid}", json={"event_date": (today - timedelta(days=35)).isoformat()})
    assert r.status_code == 409
    assert r.json()["detail"] == "error.period_too_close"


async def test_unknown_event_404(client):
    r = await client.patch("/api/events/00000000-0000-0000-0000-000000000000", json={"event_date": date.today().isoformat()})
    assert r.status_code == 404

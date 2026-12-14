# SPDX-License-Identifier: AGPL-3.0-or-later
"""Multi-account helpers for couple-mode tests (fixture ``world`` in conftest)."""

from datetime import date, timedelta

from httpx import ASGITransport, AsyncClient
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.deps import get_current_user
from app.database import get_session
from app.main import create_app
from app.models.space import Space
from app.models.user import User


class World:
    """Several accounts against one app; ``as_(user)`` switches identity."""

    def __init__(self, session: AsyncSession):
        self.session = session
        self.current: User | None = None
        app = create_app()

        async def _session():
            yield session

        async def _user():
            assert self.current is not None
            return self.current

        app.dependency_overrides[get_session] = _session
        app.dependency_overrides[get_current_user] = _user
        self.client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")

    async def new_user(self, email: str) -> User:
        u = User(email=email)
        self.session.add(u)
        await self.session.commit()
        await self.session.refresh(u)
        return u

    def as_(self, user: User) -> AsyncClient:
        self.current = user
        return self.client


async def period(c: AsyncClient, days_ago: int):
    d = (date.today() - timedelta(days=days_ago)).isoformat()
    r = await c.post("/api/events", json={"event_type": "period_started", "event_date": d})
    assert r.status_code == 201, r.text


async def invite_token(session: AsyncSession, user: User) -> str:
    space = await session.get(Space, user.space_id)
    await session.refresh(space)
    return space.invite_token


async def couple(world: World, session: AsyncSession) -> tuple[User, User]:
    """Marie (owner) and Tom (observer), consent granted."""
    marie = await world.new_user("marie@example.com")
    tom = await world.new_user("tom@example.com")
    c = world.as_(marie)
    await c.post("/api/space/role", json={"role": "menstruating"})
    await c.post("/api/space/invite", json={"email": "tom@example.com"})
    token = await invite_token(session, marie)
    await world.as_(tom).post(f"/api/invite/{token}/accept")
    return marie, tom

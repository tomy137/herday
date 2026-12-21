# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check-in routes. Exist only for the menstruating person: anyone else gets a
plain 404, so the feature can't even be detected from the partner's account."""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field, field_validator
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.deps import get_member
from app.database import get_session
from app.services import wellbeing as svc
from app.services.space import Member

router = APIRouter(prefix="/api/wellbeing", tags=["wellbeing"], include_in_schema=False)


def _her(member: Member = Depends(get_member)) -> Member:
    if member.role != "menstruating":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    return member


class Due(BaseModel):
    due: bool
    item: int | None = None  # number of the question to ask


class Answer(BaseModel):
    """``item`` + ``yes``; without an answer it means « plus tard »."""

    item: int | None = Field(default=None, ge=1, le=svc.ITEMS)
    yes: bool | None = None
    level: str | None = None  # app builds that predate the one-by-one questions
    note: str | None = None

    @field_validator("level")
    @classmethod
    def _level(cls, v: str | None) -> str | None:
        if v is not None and v not in svc.LEVELS:
            raise ValueError("error.invalid_level")
        return v

    @field_validator("note")
    @classmethod
    def _note(cls, v: str | None) -> str | None:
        v = (v or "").strip() or None
        if v is not None and len(v) > svc.NOTE_MAX:
            raise ValueError("error.text_too_long")
        return v


class HistoryItem(BaseModel):
    date: datetime
    item: int | None
    yes: bool | None
    level: str | None
    note: str | None


class Prefs(BaseModel):
    enabled: bool


@router.get("/due", response_model=Due)
async def due(member: Member = Depends(_her), session: AsyncSession = Depends(get_session)):
    result = await svc.is_due(member.user, session)
    await session.commit()
    return Due(due=result, item=await svc.next_item(member.user, session) if result else None)


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
async def post_answer(body: Answer, member: Member = Depends(_her), session: AsyncSession = Depends(get_session)):
    payload = None
    if body.item is not None and body.yes is not None:
        payload = {"item": body.item, "yes": body.yes, "note": body.note}
    elif body.level is not None:
        payload = {"level": body.level, "note": body.note}
    await svc.answer(member.user, payload, session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/history", response_model=list[HistoryItem])
async def get_history(member: Member = Depends(_her), session: AsyncSession = Depends(get_session)):
    return await svc.history(member.user, session)


@router.delete("/history", status_code=status.HTTP_204_NO_CONTENT)
async def delete_history(member: Member = Depends(_her), session: AsyncSession = Depends(get_session)):
    await svc.erase(member.user, session)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/prefs", response_model=Prefs)
async def get_prefs(member: Member = Depends(_her), session: AsyncSession = Depends(get_session)):
    pref = await svc.get_pref(member.user, session)
    await session.commit()
    return Prefs(enabled=pref.enabled)


@router.put("/prefs", response_model=Prefs)
async def put_prefs(body: Prefs, member: Member = Depends(_her), session: AsyncSession = Depends(get_session)):
    pref = await svc.get_pref(member.user, session)
    pref.enabled = body.enabled
    session.add(pref)
    await session.commit()
    return Prefs(enabled=pref.enabled)

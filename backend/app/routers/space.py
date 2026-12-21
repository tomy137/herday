# SPDX-License-Identifier: AGPL-3.0-or-later
"""Couple space routes: status, role, invitations, consent, members, export."""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.deps import get_current_user, get_member
from app.database import get_session
from app.models.user import User
from app.routers.auth import issue_session
from app.schemas.auth import TokenResponse
from app.schemas.space import (
    AcceptRequest,
    HistorySummary,
    ImportDecision,
    InviteHistories,
    InviteInfo,
    InviteRequest,
    RoleChoice,
    SpaceInvite,
    SpaceMember,
    SpaceStatus,
)
from app.services import space as svc
from app.services.auth import get_or_create_user
from app.services.email import send_invite_accepted_emails, send_space_invite_email
from app.services.space import Member

router = APIRouter(tags=["space"])


async def _status(member: Member, session: AsyncSession) -> SpaceStatus:
    space = member.space
    members = await svc.members_of(space.id, session)
    invite = None
    if space.invite_email and space.invite_role:
        invite = SpaceInvite(
            email=space.invite_email,
            role=space.invite_role,
            sent_at=space.invite_sent_at,
            can_resend=svc.can_remind(space),
        )
    return SpaceStatus(
        role=member.role,
        is_owner=member.is_owner,
        consent_status=space.consent_status,
        locked=member.locked,
        grace_until=space.grace_until if space.consent_status != "granted" else None,
        members=[
            SpaceMember(
                id=u.id, email=u.email, role=u.role, is_me=u.id == member.user.id,
                since=u.created_at.date(),
            )
            for u in members
        ],
        invite=invite,
        import_candidate_cycles=(
            await svc.import_candidate_cycles(space, session) if member.is_owner else None
        ),
    )


@router.get("/api/space", response_model=SpaceStatus)
async def get_space(
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    return await _status(member, session)


@router.post("/api/space/role", response_model=SpaceStatus)
async def set_role(
    body: RoleChoice,
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    await svc.choose_role(member, body.role, session)
    return await _status(member, session)


@router.post("/api/space/invite", response_model=SpaceStatus)
async def invite(
    body: InviteRequest,
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    space, send = await svc.create_invite(member, str(body.email), session)
    if send:
        try:
            await send_space_invite_email(
                space.invite_email,
                member.user.email,
                space.invite_token,
                space.invite_role,
                member.user.locale,
            )
        except Exception:
            # Don't burn an attempt on a mail failure.
            space.invite_send_count -= 1
            session.add(space)
            await session.commit()
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "error.email_send_failed")
    return await _status(member, session)


@router.get("/api/invite/{token}", response_model=InviteInfo)
async def invite_info(token: str, session: AsyncSession = Depends(get_session)):
    space = await svc.space_by_token(token, session)
    inviter = await svc.inviter_of(space, session)
    return InviteInfo(
        inviter_email=inviter.email if inviter else None,
        invitee_email=space.invite_email,
        invitee_role=space.invite_role,
        inviter_since=inviter.created_at.date() if inviter else None,
    )


@router.get("/api/invite/{token}/histories", response_model=InviteHistories | None)
async def invite_histories(token: str, session: AsyncSession = Depends(get_session)):
    """Period dates on each side; null when there is nothing to choose.

    Same proof as accepting: the link only reached the invited mailbox.
    """
    found = await svc.invite_histories(token, session)
    if found is None:
        return None
    yours, theirs = (
        HistorySummary(count=len(d), first=d[0], last=d[-1]) for d in (found.yours, found.theirs)
    )
    return InviteHistories(yours=yours, theirs=theirs, added=found.added)


async def _accept(
    token: str,
    user: User,
    body: AcceptRequest | None,
    tasks: BackgroundTasks,
    session: AsyncSession,
) -> None:
    """Join, then tell both sides by e-mail (after the response, best effort)."""
    inviter = await svc.inviter_of(await svc.space_by_token(token, session), session)
    await svc.accept_invite(token, user, body.keep if body else None, session)
    if inviter is not None:
        await session.refresh(inviter)
        await session.refresh(user)
        tasks.add_task(
            send_invite_accepted_emails,
            inviter_email=inviter.email,
            inviter_locale=inviter.locale,
            joiner_email=user.email,
            joiner_locale=user.locale,
            joiner_role=user.role,
        )


@router.post("/api/invite/{token}/accept", status_code=status.HTTP_204_NO_CONTENT)
async def accept(
    token: str,
    tasks: BackgroundTasks,
    body: AcceptRequest | None = None,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    await _accept(token, user, body, tasks, session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/api/invite/{token}/accept-and-login", response_model=TokenResponse)
async def accept_and_login(
    token: str,
    response: Response,
    tasks: BackgroundTasks,
    body: AcceptRequest | None = None,
    session: AsyncSession = Depends(get_session),
):
    """One-click acceptance from the invitation e-mail, without a login code.

    Holding the link proves control of the invited mailbox, exactly like a
    magic link: the invitee's account is found or created, she joins, and is
    signed in. The link is single-use (cleared on acceptance) and expires.
    If both sides have a history, the 409 leaves the link valid so she can
    retry with her choice.
    """
    space = await svc.space_by_token(token, session)
    user = await get_or_create_user(space.invite_email, session)
    await _accept(token, user, body, tasks, session)
    return issue_session(user.id, response)


@router.post("/api/invite/{token}/decline", status_code=status.HTTP_204_NO_CONTENT)
async def decline(token: str, session: AsyncSession = Depends(get_session)):
    await svc.decline_invite(token, session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/api/space/import", response_model=SpaceStatus)
async def import_history(
    body: ImportDecision,
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    await svc.resolve_import(member, body.action, session)
    return await _status(member, session)


@router.delete("/api/space/members/{user_id}", response_model=SpaceStatus)
async def remove_member(
    user_id: uuid.UUID,
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    await svc.remove_member(member, user_id, session)
    return await _status(member, session)


@router.post("/api/space/leave", status_code=status.HTTP_204_NO_CONTENT)
async def leave(
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    await svc.leave_space(member, session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/api/space/export")
async def export(
    member: Member = Depends(get_member),
    session: AsyncSession = Depends(get_session),
):
    """Her data, as JSON (see ``services.space.export_space``)."""
    return await svc.export_space(member, session)

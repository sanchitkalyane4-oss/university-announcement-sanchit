import secrets
import string
from datetime import datetime, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.core.database import get_db
from app.core.security import enforce_join_rate_limit, get_current_user
from app.models.community import Community, CommunityMembership, User
from app.schemas.community import (
    CommunityCreateRequest,
    CommunityJoinRequest,
    CommunityResponse,
    MembershipDecisionRequest,
    MembershipRequestItem,
    MyCommunityItem,
)

router = APIRouter(prefix="/api/v1/communities", tags=["Communities"])

_CODE_ALPHABET = string.ascii_uppercase + string.digits


def _generate_invite_code(db: Session) -> str:
    for _ in range(10):
        suffix = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
        code = f"NOIR-{suffix}"
        exists = db.execute(
            select(Community.id).where(Community.invite_code == code)
        ).scalar_one_or_none()
        if exists is None:
            return code
    raise HTTPException(status_code=500, detail="Could not generate unique invite code.")


def require_community_membership(
    db: Session,
    community_id: UUID,
    user: User,
    *,
    require_admin: bool = False,
) -> CommunityMembership:
    """Verify the user is an approved member (or admin) of the given community."""
    stmt = select(CommunityMembership).where(
        CommunityMembership.community_id == community_id,
        CommunityMembership.user_id == user.id,
    )
    membership = db.execute(stmt).scalar_one_or_none()
    if membership is None or membership.status != "approved":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you must be an approved member of this private community.",
        )
    if require_admin and membership.member_role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the Community Admin can perform this action.",
        )
    return membership


@router.post("", response_model=CommunityResponse, status_code=status.HTTP_201_CREATED)
def create_community(
    payload: CommunityCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommunityResponse:
    """Create a private student community (Community Admin / College Admin only)."""
    if current_user.role not in ("community_admin", "college_admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Community Admins (Team Leads / Club Managers) can create communities.",
        )

    code = _generate_invite_code(db)
    community = Community(
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
        category=payload.category,
        invite_code=code,
        created_by=current_user.id,
        is_active=True,
    )
    db.add(community)
    db.flush()

    creator_membership = CommunityMembership(
        community_id=community.id,
        user_id=current_user.id,
        member_role="admin",
        status="approved",
        approved_at=datetime.now(timezone.utc),
        approved_by=current_user.id,
    )
    db.add(creator_membership)
    db.commit()
    db.refresh(community)
    return CommunityResponse.model_validate(community)


@router.get("/my", response_model=list[MyCommunityItem])
def list_my_communities(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MyCommunityItem]:
    """List all communities the current user belongs to or has requested to join."""
    stmt = (
        select(CommunityMembership)
        .options(joinedload(CommunityMembership.community))
        .where(CommunityMembership.user_id == current_user.id)
        .order_by(CommunityMembership.requested_at.desc())
    )
    memberships = db.execute(stmt).scalars().all()
    return [
        MyCommunityItem(
            community=CommunityResponse.model_validate(m.community),
            member_role=m.member_role,
            status=m.status,
            requested_at=m.requested_at,
            approved_at=m.approved_at,
        )
        for m in memberships
    ]


@router.post("/join", response_model=MyCommunityItem, status_code=status.HTTP_201_CREATED)
def request_to_join_community(
    request: Request,
    payload: CommunityJoinRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MyCommunityItem:
    """Submit a join request using a community's unique invite code (requires admin approval)."""
    enforce_join_rate_limit(request)
    normalized_code = payload.invite_code.strip().upper()
    community = db.execute(
        select(Community).where(Community.invite_code == normalized_code, Community.is_active.is_(True))
    ).scalar_one_or_none()
    if community is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invalid or inactive community invite code.",
        )

    existing = db.execute(
        select(CommunityMembership).where(
            CommunityMembership.community_id == community.id,
            CommunityMembership.user_id == current_user.id,
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.status == "approved":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You are already an approved member of this community.",
            )
        if existing.status == "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Your join request is already pending admin approval.",
            )
        # Allow re-request if previously rejected
        existing.status = "pending"
        existing.requested_at = datetime.now(timezone.utc)
        existing.approved_at = None
        existing.approved_by = None
        db.commit()
        db.refresh(existing)
        return MyCommunityItem(
            community=CommunityResponse.model_validate(community),
            member_role=existing.member_role,
            status=existing.status,
            requested_at=existing.requested_at,
            approved_at=existing.approved_at,
        )

    membership = CommunityMembership(
        community_id=community.id,
        user_id=current_user.id,
        member_role="member",
        status="pending",
    )
    db.add(membership)
    db.commit()
    db.refresh(membership)
    return MyCommunityItem(
        community=CommunityResponse.model_validate(community),
        member_role=membership.member_role,
        status=membership.status,
        requested_at=membership.requested_at,
        approved_at=membership.approved_at,
    )


@router.get("/{community_id}", response_model=MyCommunityItem)
def get_community_details(
    community_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MyCommunityItem:
    """Get details of a private community (approved members only)."""
    membership = require_community_membership(db, community_id, current_user)
    community = db.execute(select(Community).where(Community.id == community_id)).scalar_one()
    return MyCommunityItem(
        community=CommunityResponse.model_validate(community),
        member_role=membership.member_role,
        status=membership.status,
        requested_at=membership.requested_at,
        approved_at=membership.approved_at,
    )


@router.get("/{community_id}/requests", response_model=list[MembershipRequestItem])
def list_community_requests(
    community_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MembershipRequestItem]:
    """List pending and active member requests (Community Admin only)."""
    require_community_membership(db, community_id, current_user, require_admin=True)
    stmt = (
        select(CommunityMembership)
        .options(joinedload(CommunityMembership.user))
        .where(CommunityMembership.community_id == community_id)
        .order_by(CommunityMembership.requested_at.desc())
    )
    rows = db.execute(stmt).scalars().all()
    return [
        MembershipRequestItem(
            id=r.id,
            community_id=r.community_id,
            user_id=r.user_id,
            user_name=r.user.name,
            user_email=r.user.email,
            member_role=r.member_role,
            status=r.status,
            requested_at=r.requested_at,
            approved_at=r.approved_at,
        )
        for r in rows
    ]


@router.patch("/{community_id}/requests/{membership_id}", response_model=MembershipRequestItem)
def decide_membership_request(
    community_id: UUID,
    membership_id: UUID,
    payload: MembershipDecisionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MembershipRequestItem:
    """Approve or reject a student's join request (Community Admin only)."""
    require_community_membership(db, community_id, current_user, require_admin=True)
    membership = db.execute(
        select(CommunityMembership)
        .options(joinedload(CommunityMembership.user))
        .where(
            CommunityMembership.id == membership_id,
            CommunityMembership.community_id == community_id,
        )
    ).scalar_one_or_none()
    if membership is None:
        raise HTTPException(status_code=404, detail="Membership request not found.")
    if membership.member_role == "admin":
        raise HTTPException(status_code=400, detail="Cannot modify the community creator.")

    membership.status = "approved" if payload.action == "approve" else "rejected"
    membership.approved_at = datetime.now(timezone.utc) if payload.action == "approve" else None
    membership.approved_by = current_user.id
    db.commit()
    db.refresh(membership)

    return MembershipRequestItem(
        id=membership.id,
        community_id=membership.community_id,
        user_id=membership.user_id,
        user_name=membership.user.name,
        user_email=membership.user.email,
        member_role=membership.member_role,
        status=membership.status,
        requested_at=membership.requested_at,
        approved_at=membership.approved_at,
    )


@router.post("/{community_id}/regenerate-code", response_model=CommunityResponse)
def regenerate_invite_code(
    community_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommunityResponse:
    """Generate a fresh invite code for the community (Community Admin only)."""
    require_community_membership(db, community_id, current_user, require_admin=True)
    community = db.execute(select(Community).where(Community.id == community_id)).scalar_one()
    community.invite_code = _generate_invite_code(db)
    db.commit()
    db.refresh(community)
    return CommunityResponse.model_validate(community)

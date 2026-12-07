from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.db.session import get_db
from app.models.user import User
from app.models.revoked_token import RevokedToken
from app.models.audit import AuditEvent
from app.schemas.user import (
    UserCreate,
    UserLogin,
    UserOut,
    Token,
    UserProvisionRequest,
    ChangePasswordRequest,
    UserStatusUpdateRequest,
)
from app.core.security import verify_password, get_password_hash, create_access_token, decode_token
from app.core.roles import Role
from app.core.rate_limit import login_throttle, get_client_ip
from app.core.exceptions import ConflictException, EntityNotFoundException, PermissionDeniedException
from app.api.deps import oauth2_scheme, require_current_user, require_admin_or_above

router = APIRouter(prefix="/auth", tags=["Authentication & Access Control"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register_citizen(user_in: UserCreate, db: AsyncSession = Depends(get_db)):
    """
    Public registration endpoint for citizens.
    Self-registration is restricted strictly to the CITIZEN role.
    """
    existing = await db.execute(select(User).filter(User.email == user_in.email))
    if existing.scalar_one_or_none():
        raise ConflictException(f"User with email '{user_in.email}' already exists.")

    new_user = User(
        email=user_in.email,
        full_name=user_in.full_name,
        hashed_password=get_password_hash(user_in.password),
        role=Role.CITIZEN.value,
        assigned_district_id=None,
        assigned_state_id=None,
        is_active=True,
    )
    db.add(new_user)
    await db.flush()

    audit = AuditEvent(
        actor=new_user.email,
        action="citizen_registered",
        affected_record=f"User:{new_user.id}",
    )
    db.add(audit)
    await db.commit()
    await db.refresh(new_user)
    return new_user


@router.post("/provision", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def provision_officer_or_admin(
    user_in: UserProvisionRequest,
    current_user: User = Depends(require_admin_or_above),
    db: AsyncSession = Depends(get_db),
):
    """
    Administrative provisioning endpoint.
    Only State Administrators and System Administrators can provision officers and admins.
    """
    normalized_role = Role.normalize(user_in.role)
    if current_user.normalized_role == Role.STATE_ADMIN:
        if normalized_role not in {Role.DISTRICT_OFFICER}:
            raise HTTPException(
                status_code=403,
                detail="State Administrators can only provision District Officers.",
            )
        user_in.assigned_state_id = current_user.assigned_state_id

    existing = await db.execute(select(User).filter(User.email == user_in.email))
    if existing.scalar_one_or_none():
        raise ConflictException(f"User with email '{user_in.email}' already exists.")

    new_user = User(
        email=user_in.email,
        full_name=user_in.full_name,
        hashed_password=get_password_hash(user_in.password),
        role=normalized_role.value,
        assigned_district_id=user_in.assigned_district_id,
        assigned_state_id=user_in.assigned_state_id,
        is_active=True,
    )
    db.add(new_user)
    await db.flush()

    audit = AuditEvent(
        actor=current_user.email,
        action=f"provision_{normalized_role.value}",
        affected_record=f"User:{new_user.id}",
        details={"role": normalized_role.value, "district": user_in.assigned_district_id, "state": user_in.assigned_state_id},
    )
    db.add(audit)
    await db.commit()
    await db.refresh(new_user)
    return new_user


@router.post("/login", response_model=Token)
async def login(credentials: UserLogin, request: Request, db: AsyncSession = Depends(get_db)):
    client_ip = get_client_ip(request)
    actor_email = (credentials.email or "").strip().lower()[:150] or "unknown"

    wait = login_throttle.retry_after(client_ip, credentials.email)
    if wait:
        db.add(
            AuditEvent(
                actor=actor_email,
                action="login_locked_out",
                affected_record=f"Auth:{actor_email}",
                details={"ip": client_ip, "retry_after_seconds": wait},
            )
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed login attempts. Try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )

    result = await db.execute(select(User).filter(User.email == credentials.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(credentials.password, user.hashed_password):
        login_throttle.record_failure(client_ip, credentials.email)
        db.add(
            AuditEvent(
                actor=actor_email,
                action="login_failed",
                affected_record=f"User:{user.id}" if user else f"Auth:{actor_email}",
                details={"ip": client_ip, "reason": "invalid_credentials"},
            )
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect email or password",
        )

    if not user.is_active:
        db.add(
            AuditEvent(
                actor=user.email,
                action="login_failed",
                affected_record=f"User:{user.id}",
                details={"ip": client_ip, "reason": "account_deactivated"},
            )
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account is deactivated",
        )

    login_throttle.reset(client_ip, credentials.email)
    token = create_access_token(subject=user.id)
    db.add(
        AuditEvent(
            actor=user.email,
            action="login_success",
            affected_record=f"User:{user.id}",
            details={"ip": client_ip, "role": user.role},
        )
    )
    await db.commit()

    return {
        "access_token": token,
        "token_type": "bearer",
        "role": user.role,
        "user_id": user.id,
        "assigned_district_id": user.assigned_district_id,
        "assigned_state_id": user.assigned_state_id,
    }


@router.post("/logout", status_code=status.HTTP_200_OK)
async def logout(
    token: str = Depends(oauth2_scheme),
    current_user: User = Depends(require_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Revokes the caller's active JWT token (`jti`) and logs sign-out."""
    payload = decode_token(token) if token else None
    jti = payload.get("jti") if payload else None
    exp_ts = payload.get("exp") if payload else None
    expires_at = datetime.fromtimestamp(exp_ts, tz=timezone.utc) if isinstance(exp_ts, (int, float)) else None

    if jti:
        existing = await db.execute(select(RevokedToken).filter(RevokedToken.jti == str(jti)))
        if not existing.scalar_one_or_none():
            db.add(RevokedToken(jti=str(jti), user_id=current_user.id, expires_at=expires_at))

    db.add(
        AuditEvent(
            actor=current_user.email,
            action="user_logout",
            affected_record=f"User:{current_user.id}",
        )
    )
    await db.commit()
    return {"status": "logged_out", "token_revoked": bool(jti)}


@router.post("/change-password", status_code=status.HTTP_200_OK)
async def change_password(
    payload_in: ChangePasswordRequest,
    token: str = Depends(oauth2_scheme),
    current_user: User = Depends(require_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Changes authenticated user's password after verifying current password and revokes active token."""
    if not verify_password(payload_in.current_password, current_user.hashed_password):
        db.add(
            AuditEvent(
                actor=current_user.email,
                action="password_change_failed",
                affected_record=f"User:{current_user.id}",
                details={"reason": "invalid_current_password"},
            )
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    current_user.hashed_password = get_password_hash(payload_in.new_password)
    current_user.updated_at = datetime.now(timezone.utc)
    db.add(current_user)

    jwt_payload = decode_token(token) if token else None
    jti = jwt_payload.get("jti") if jwt_payload else None
    exp_ts = jwt_payload.get("exp") if jwt_payload else None
    expires_at = datetime.fromtimestamp(exp_ts, tz=timezone.utc) if isinstance(exp_ts, (int, float)) else None
    if jti:
        existing = await db.execute(select(RevokedToken).filter(RevokedToken.jti == str(jti)))
        if not existing.scalar_one_or_none():
            db.add(RevokedToken(jti=str(jti), user_id=current_user.id, expires_at=expires_at))

    db.add(
        AuditEvent(
            actor=current_user.email,
            action="password_changed",
            affected_record=f"User:{current_user.id}",
        )
    )
    await db.commit()
    return {"status": "password_updated", "reauthentication_required": True}


@router.patch("/users/{user_id}/status", response_model=UserOut)
async def update_user_active_status(
    user_id: int,
    status_in: UserStatusUpdateRequest,
    current_user: User = Depends(require_admin_or_above),
    db: AsyncSession = Depends(get_db),
):
    """Admin endpoint to activate or deactivate a user account."""
    if user_id == current_user.id and not status_in.is_active:
        raise HTTPException(status_code=400, detail="Administrators cannot deactivate their own account.")

    res = await db.execute(select(User).filter(User.id == user_id))
    target = res.scalar_one_or_none()
    if not target:
        raise EntityNotFoundException("User", user_id)

    if current_user.normalized_role == Role.STATE_ADMIN:
        if target.normalized_role != Role.DISTRICT_OFFICER or target.assigned_state_id != current_user.assigned_state_id:
            raise PermissionDeniedException(
                "State Administrators can only manage District Officers within their own state."
            )

    target.is_active = status_in.is_active
    target.updated_at = datetime.now(timezone.utc)
    db.add(target)

    db.add(
        AuditEvent(
            actor=current_user.email,
            action="user_activated" if status_in.is_active else "user_deactivated",
            affected_record=f"User:{target.id}",
            details={"target_email": target.email, "is_active": status_in.is_active},
        )
    )
    await db.commit()
    await db.refresh(target)
    return target


@router.get("/me", response_model=UserOut)
async def get_current_user_profile(current_user: User = Depends(require_current_user)):
    return current_user

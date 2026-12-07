from typing import List, Optional
from fastapi import APIRouter, Depends, Header, Query, Request, UploadFile, File, BackgroundTasks, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.db.session import get_db
from app.models.report import CitizenReport, ReportStatus
from app.models.user import User
from app.schemas.report import (
    CitizenReportCreate,
    CitizenReportOut,
    ReportMediaOut,
)
from app.api.deps import get_current_user, require_current_user
from app.services.report_service import report_service
from app.core.roles import Role
from app.core.rate_limit import report_submit_limiter, media_upload_limiter, get_client_ip
from app.core.security import create_report_upload_token
from app.core.exceptions import PermissionDeniedException, EntityNotFoundException

router = APIRouter(prefix="/reports", tags=["Incident Reporting"])


@router.post("", response_model=CitizenReportOut, status_code=status.HTTP_201_CREATED)
async def submit_incident_report(
    report_in: CitizenReportCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    current_user: Optional[User] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Submits a new citizen hazard report.
    - Enforces per-client submission rate limiting.
    - Resolves geographic district containment (rejects invalid/orphaned coords).
    - Issues short-lived scoped upload_token for anonymous creator attachments.
    """
    client_ip = get_client_ip(request)
    wait = report_submit_limiter.check_and_consume(client_ip)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many incident reports submitted. Please try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )

    report = await report_service.submit_report(
        db=db,
        user=current_user,
        type=report_in.type,
        description=report_in.description,
        latitude=report_in.latitude,
        longitude=report_in.longitude,
        background_tasks=background_tasks,
    )
    out = CitizenReportOut.model_validate(report)
    if current_user is None:
        out.upload_token = create_report_upload_token(report.id)
    return out


@router.post("/{report_id}/media", response_model=ReportMediaOut, status_code=status.HTTP_201_CREATED)
async def upload_report_attachment(
    report_id: int,
    request: Request,
    file: UploadFile = File(..., description="Image, video, or PDF attachment"),
    x_upload_token: Optional[str] = Header(default=None, alias="X-Upload-Token"),
    upload_token: Optional[str] = Query(default=None),
    current_user: Optional[User] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Uploads supporting media proof to an existing incident report.
    Requires authenticated owner/jurisdiction officer OR scoped creator upload_token.
    """
    client_ip = get_client_ip(request)
    wait = media_upload_limiter.check_and_consume(client_ip)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Upload rate limit exceeded. Try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )

    return await report_service.upload_report_media(
        db=db,
        user=current_user,
        report_id=report_id,
        file=file,
        upload_token=x_upload_token or upload_token,
    )


@router.get("/{report_id}/media/{media_id}")
async def download_report_attachment(
    report_id: int,
    media_id: int,
    current_user: Optional[User] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Serves attached incident media under strict access control:
    - VERIFIED reports: public view
    - Unverified/rejected reports: report owner or authorized district/state/system officer only.
    """
    media, safe_path = await report_service.get_report_media_for_access(
        db=db,
        user=current_user,
        report_id=report_id,
        media_id=media_id,
    )
    return FileResponse(
        path=str(safe_path),
        media_type=media.content_type,
        filename=media.file_name or safe_path.name,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/my", response_model=List[CitizenReportOut])
async def get_my_submitted_reports(
    current_user: User = Depends(require_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves all reports submitted by the authenticated citizen with review history."""
    return await report_service.get_citizen_own_reports(db=db, user=current_user)


@router.get("", response_model=List[CitizenReportOut])
async def get_public_verified_reports(
    district_id: Optional[int] = Query(None, description="Filter by district"),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """
    Public verified incident feed.
    ENFORCEMENT RULE: Citizens and public map endpoints NEVER receive unverified reports.
    Only reports reviewed and marked VERIFIED by authorized officers appear here.
    """
    return await report_service.get_public_verified_reports(
        db=db,
        district_id=district_id,
        limit=limit,
    )


@router.get("/{report_id}", response_model=CitizenReportOut)
async def get_report_detail(
    report_id: int,
    current_user: Optional[User] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Retrieves incident report details.
    - Public / Unauthenticated: permitted ONLY if report is VERIFIED.
    - Citizen: permitted if it is their own report OR if it is VERIFIED.
    - Officer / Admin: permitted if within their jurisdiction.
    """
    q = (
        select(CitizenReport)
        .options(selectinload(CitizenReport.media), selectinload(CitizenReport.reviews))
        .filter(CitizenReport.id == report_id)
    )
    res = await db.execute(q)
    report = res.scalar_one_or_none()
    if not report:
        raise EntityNotFoundException("CitizenReport", report_id)

    # Check access rule
    if report.status == ReportStatus.VERIFIED:
        return report

    if current_user:
        user_role = current_user.normalized_role
        if user_role in {Role.SYSTEM_ADMIN, Role.STATE_ADMIN}:
            return report
        if user_role == Role.DISTRICT_OFFICER and report.district_id == current_user.assigned_district_id:
            return report
        if report.user_id == current_user.id:
            return report

    raise PermissionDeniedException("This report is currently under verification and not publicly viewable.")

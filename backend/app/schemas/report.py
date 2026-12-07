from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator


class ReportMediaOut(BaseModel):
    id: int
    report_id: int
    file_path: str
    file_name: Optional[str] = None
    file_size_bytes: Optional[int] = None
    content_type: str
    uploaded_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ReportReviewOut(BaseModel):
    id: int
    report_id: int
    reviewer_id: int
    decision: str
    notes: Optional[str] = None
    timestamp: datetime

    model_config = ConfigDict(from_attributes=True)


class CitizenReportCreate(BaseModel):
    type: str = Field(..., description="flood, waterlogging, landslide, etc.")
    description: str = Field(..., min_length=5, description="Factual description of hazard incident")
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)

    @model_validator(mode="after")
    def validate_service_coordinates(self):
        if abs(self.latitude) < 0.001 and abs(self.longitude) < 0.001:
            raise ValueError("Invalid (0, 0) coordinates. Provide a valid incident location.")
        if not (6.0 <= self.latitude <= 38.0 and 68.0 <= self.longitude <= 98.0):
            raise ValueError("Coordinates are outside the Indian service envelope (lat 6..38, lon 68..98).")
        return self


class CitizenReportReviewCreate(BaseModel):
    decision: str = Field(..., description="verified, rejected, resolved")
    notes: Optional[str] = Field(None, description="Officer verification remarks")


class CitizenReportReopenRequest(BaseModel):
    notes: str = Field(..., min_length=5, description="Justification for reopening incident investigation")


class CitizenReportOut(BaseModel):
    id: int
    user_id: Optional[int] = None
    district_id: Optional[int] = None
    assigned_officer_id: Optional[int] = None
    type: str
    description: str
    latitude: float
    longitude: float
    status: str
    confidence_score: float
    is_duplicate: bool
    duplicate_of_id: Optional[int] = None
    reopened_count: int = 0
    reopened_at: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    media: List[ReportMediaOut] = []
    reviews: List[ReportReviewOut] = []
    upload_token: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

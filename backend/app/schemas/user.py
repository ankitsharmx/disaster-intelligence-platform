import re
from typing import Optional
from datetime import datetime
from pydantic import BaseModel, EmailStr, ConfigDict, Field, field_validator
from app.core.roles import Role


_STRONG_PASSWORD_RE = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$")


def validate_strong_password(value: str) -> str:
    if not _STRONG_PASSWORD_RE.match(value or ""):
        raise ValueError(
            "Password must be at least 8 characters long and include uppercase, lowercase, a digit, and a special character."
        )
    return value


class UserBase(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None
    role: str = Role.CITIZEN.value
    assigned_district_id: Optional[int] = None
    assigned_state_id: Optional[int] = None


class UserCreate(UserBase):
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class UserProvisionRequest(UserBase):
    """Admin-only provisioning request for officers and administrators."""
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class UserStatusUpdateRequest(BaseModel):
    is_active: bool


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(UserBase):
    id: int
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    token_type: str
    role: str
    user_id: int
    assigned_district_id: Optional[int] = None
    assigned_state_id: Optional[int] = None

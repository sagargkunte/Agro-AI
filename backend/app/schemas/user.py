"""
AgriConnect AI - User Profile Pydantic Schemas
"""

from datetime import datetime
from typing import Optional, List, Literal
from pydantic import BaseModel, EmailStr, Field


class FarmLocation(BaseModel):
    """Geographic coordinates for farm location."""

    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class UserResponse(BaseModel):
    """Safe user profile representation (excludes password_hash)."""

    id: str
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    role: str
    is_active: bool
    is_verified: bool
    preferred_language: str
    profile_image: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    # Farmer fields
    farm_address: Optional[str] = None
    farm_location: Optional[dict] = None
    farm_size: Optional[str] = None
    crops_grown: List[str] = Field(default_factory=list)
    farming_experience_years: Optional[int] = None
    district: Optional[str] = None
    state: Optional[str] = None

    # Buyer fields
    business_name: Optional[str] = None
    business_type: Optional[str] = None
    business_address: Optional[str] = None
    gst_number: Optional[str] = None


class PublicUserResponse(BaseModel):
    """Limited public profile shown on marketplace listings/bids."""

    id: str
    full_name: str
    role: str
    profile_image: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    farm_size: Optional[str] = None
    crops_grown: List[str] = Field(default_factory=list)
    farming_experience_years: Optional[int] = None
    business_name: Optional[str] = None
    business_type: Optional[str] = None
    created_at: datetime


from app.schemas.auth import SUPPORTED_LANGUAGES


class UserProfileUpdateRequest(BaseModel):
    """Editable user profile fields."""

    full_name: Optional[str] = Field(None, min_length=2, max_length=100)
    phone: Optional[str] = Field(None, min_length=10, max_length=15)
    preferred_language: Optional[SUPPORTED_LANGUAGES] = None

    # Farmer fields
    farm_address: Optional[str] = Field(None, max_length=300)
    farm_location: Optional[FarmLocation] = None
    farm_size: Optional[str] = Field(None, max_length=50)
    crops_grown: Optional[List[str]] = None
    farming_experience_years: Optional[int] = Field(None, ge=0, le=90)
    district: Optional[str] = Field(None, max_length=100)
    state: Optional[str] = Field(None, max_length=100)

    # Buyer fields
    business_name: Optional[str] = Field(None, max_length=150)
    business_type: Optional[Literal["wholesaler", "retailer", "consumer", "company"]] = None
    business_address: Optional[str] = Field(None, max_length=300)
    gst_number: Optional[str] = Field(None, max_length=20)


class TokenResponse(BaseModel):
    """JWT authentication token pair with user payload."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse

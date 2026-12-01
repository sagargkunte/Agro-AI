"""
AgriConnect AI - Authentication Pydantic Schemas
"""

from typing import Optional, List, Literal
from pydantic import BaseModel, EmailStr, Field


SUPPORTED_LANGUAGES = Literal[
    "en",
    "as", "bn", "brx", "doi", "gu", "hi", "kn", "ks", "kok", "mai",
    "ml", "mni", "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur",
]


class UserRegisterRequest(BaseModel):
    """Public registration request (restricted to farmer and buyer)."""

    full_name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: Optional[str] = Field(None, min_length=10, max_length=15)
    password: str = Field(..., min_length=8, max_length=72)
    role: Literal["farmer", "buyer"]
    preferred_language: SUPPORTED_LANGUAGES = "en"

    # Optional farmer fields at registration
    farm_address: Optional[str] = Field(None, max_length=300)
    district: Optional[str] = Field(None, max_length=100)
    state: Optional[str] = Field(default="Karnataka", max_length=100)
    crops_grown: Optional[List[str]] = Field(default_factory=list)

    # Optional buyer fields at registration
    business_name: Optional[str] = Field(None, max_length=150)
    business_type: Optional[Literal["wholesaler", "retailer", "consumer", "company"]] = None


class UserLoginRequest(BaseModel):
    """Email + password login request."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=72)


class RefreshTokenRequest(BaseModel):
    """Refresh token exchange request."""

    refresh_token: str = Field(..., min_length=10)


class ChangePasswordRequest(BaseModel):
    """Password change request for authenticated user."""

    current_password: str = Field(..., min_length=1, max_length=72)
    new_password: str = Field(..., min_length=8, max_length=72)


class OtpSendRequest(BaseModel):
    """Request to send a 6-digit mobile verification OTP."""

    phone: str = Field(..., min_length=10, max_length=15)


class OtpVerifyRequest(BaseModel):
    """Request to verify a 6-digit mobile OTP."""

    phone: str = Field(..., min_length=10, max_length=15)
    otp: str = Field(..., min_length=4, max_length=8)

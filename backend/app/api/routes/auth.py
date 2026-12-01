"""
AgriConnect AI - Authentication Routes
Free farmer/buyer registration, JWT login, token refresh, and current user lookup.
"""

from datetime import datetime, timedelta, timezone
import re
import secrets
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from beanie import PydanticObjectId

from app.models.user import User
from app.models.wallet import Wallet
from app.models.reward import RewardPoints
from app.schemas.auth import (
    UserRegisterRequest,
    UserLoginRequest,
    RefreshTokenRequest,
    OtpSendRequest,
    OtpVerifyRequest,
)
from app.schemas.user import UserResponse, TokenResponse
from app.core.security import (
    hash_password,
    verify_password,
    decode_token,
    get_current_user,
)
from app.services.auth_service import serialize_user, issue_tokens_for_user

router = APIRouter()


async def _authenticate_user(email: str, password: str) -> User:
    """Validate email & password and ensure account is active."""
    normalized_email = email.strip().lower()
    user = await User.find_one(User.email == normalized_email)
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact support.",
        )
    return user


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register_user(payload: UserRegisterRequest):
    """Register a new Farmer (free) or Buyer account and initialize role records."""
    normalized_email = payload.email.strip().lower()

    existing = await User.find_one(User.email == normalized_email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists.",
        )

    now = datetime.now(timezone.utc)
    user = User(
        full_name=payload.full_name.strip(),
        email=normalized_email,
        phone=payload.phone.strip() if payload.phone else None,
        password_hash=hash_password(payload.password),
        role=payload.role,
        preferred_language=payload.preferred_language,
        farm_address=payload.farm_address,
        district=payload.district,
        state=payload.state,
        crops_grown=payload.crops_grown or [],
        business_name=payload.business_name,
        business_type=payload.business_type,
        is_active=True,
        is_verified=True,
        created_at=now,
        updated_at=now,
    )
    await user.insert()

    # Initialize role-specific empty records in MongoDB (no fake balances)
    if user.role == "farmer":
        reward_account = RewardPoints(
            user_id=str(user.id),
            total_points=0,
            current_level="Bronze",
            transactions_count=0,
        )
        await reward_account.insert()
    elif user.role == "buyer":
        wallet = Wallet(
            user_id=str(user.id),
            balance=0.0,
            currency="INR",
            is_active=True,
        )
        await wallet.insert()

    return issue_tokens_for_user(user)


@router.post("/login", response_model=TokenResponse)
async def login_user(payload: UserLoginRequest):
    """Authenticate user with JSON email and password and issue JWT tokens."""
    user = await _authenticate_user(payload.email, payload.password)
    return issue_tokens_for_user(user)


@router.post("/token")
async def login_oauth2_form(form_data: OAuth2PasswordRequestForm = Depends()):
    """OAuth2 password flow endpoint for Swagger UI (/docs) authorization."""
    user = await _authenticate_user(form_data.username, form_data.password)
    token_resp = issue_tokens_for_user(user)
    return {
        "access_token": token_resp.access_token,
        "token_type": "bearer",
    }


@router.post("/refresh", response_model=TokenResponse)
async def refresh_access_token(payload: RefreshTokenRequest):
    """Exchange a valid refresh token for a fresh access/refresh token pair."""
    decoded = decode_token(payload.refresh_token)
    if decoded.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    user_id = decoded.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token payload",
        )

    try:
        user = await User.get(PydanticObjectId(user_id))
    except Exception:
        user = None

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User no longer exists or is inactive",
        )

    return issue_tokens_for_user(user)


@router.get("/me", response_model=UserResponse)
async def get_authenticated_user(current_user: User = Depends(get_current_user)):
    """Return the currently authenticated user's profile."""
    return serialize_user(current_user)


# In-memory sandbox OTP store: normalized_phone -> (otp_code, expires_at)
_OTP_STORE: dict[str, tuple[str, datetime]] = {}


def _normalize_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone.strip())
    if len(digits) < 10:
        raise HTTPException(status_code=400, detail="Enter a valid 10-digit mobile number.")
    return digits[-10:]


@router.post("/send-otp")
async def send_mobile_otp(payload: OtpSendRequest):
    """Generate a 6-digit OTP for mobile verification (sandbox mode returns demo_otp)."""
    normalized = _normalize_phone(payload.phone)
    otp_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    _OTP_STORE[normalized] = (otp_code, expires_at)
    return {
        "sent": True,
        "phone": normalized,
        "expires_in_seconds": 300,
        "demo_otp": otp_code,
        "message": f"OTP sent to +91-{normalized} (Sandbox demo OTP: {otp_code})",
    }


@router.post("/verify-otp")
async def verify_mobile_otp(payload: OtpVerifyRequest):
    """Verify a previously issued 6-digit mobile OTP."""
    normalized = _normalize_phone(payload.phone)
    record = _OTP_STORE.get(normalized)
    if not record:
        raise HTTPException(status_code=400, detail="No active OTP found for this number. Please request a new OTP.")
    expected_otp, expires_at = record
    if datetime.now(timezone.utc) > expires_at:
        _OTP_STORE.pop(normalized, None)
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new one.")
    if payload.otp.strip() != expected_otp:
        raise HTTPException(status_code=400, detail="Invalid OTP code.")
    _OTP_STORE.pop(normalized, None)
    return {"verified": True, "phone": normalized, "message": "Mobile number verified successfully."}

"""
AgriConnect AI - Equipment Document Model
"""

from datetime import datetime, timezone
from typing import Optional, List
from beanie import Document, Indexed
from pydantic import Field


class Equipment(Document):
    """Agricultural equipment listing."""

    seller_id: Indexed(str) = Field(...)
    seller_name: str = Field(...)
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)
    category: Indexed(str) = Field(...)  # tractor, harvester, irrigation, sprayer, tools, other
    brand: Optional[str] = None
    condition: str = Field(default="used")  # new, used, refurbished
    price: float = Field(..., gt=0)
    negotiable: bool = Field(default=True)
    discount_percent: float = Field(default=0.0, ge=0, le=90)
    is_company_offer: bool = Field(default=False)
    sponsor_company: Optional[str] = None
    reward_points_discount: int = Field(default=0, ge=0)
    images: List[str] = Field(default_factory=list)
    location: Optional[str] = None
    location_coords: Optional[dict] = None
    contact_phone: Optional[str] = None
    status: Indexed(str) = Field(default="available")  # available, sold, removed
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "equipment"
        indexes = [
            "seller_id",
            "category",
            "status",
            "created_at",
        ]

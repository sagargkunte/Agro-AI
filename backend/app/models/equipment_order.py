"""
AgriConnect AI - Equipment Order Document Model
Tracks purchases and delivery status for Agricultural Tools & Equipment Marketplace.
"""

from datetime import datetime, timezone
from typing import Optional
from beanie import Document, Indexed
from pydantic import Field


class EquipmentOrder(Document):
    """Purchase order and tracking record for equipment/seeds/fertilizers."""

    equipment_id: Indexed(str) = Field(...)
    equipment_name: str = Field(...)
    category: str = Field(...)
    buyer_id: Indexed(str) = Field(...)
    buyer_name: str = Field(...)
    seller_id: str = Field(...)
    seller_name: str = Field(...)
    quantity: int = Field(default=1, ge=1)
    unit_price: float = Field(..., gt=0)
    discount_percent: float = Field(default=0.0, ge=0, le=90)
    reward_points_used: int = Field(default=0, ge=0)
    reward_discount_inr: float = Field(default=0.0, ge=0)
    total_amount: float = Field(..., ge=0)
    delivery_address: str = Field(..., min_length=3, max_length=300)
    tracking_status: Indexed(str) = Field(default="confirmed")  # confirmed, packed, shipped, delivered
    tracking_number: str = Field(...)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "equipment_orders"
        indexes = [
            "buyer_id",
            "equipment_id",
            "tracking_status",
            "created_at",
        ]

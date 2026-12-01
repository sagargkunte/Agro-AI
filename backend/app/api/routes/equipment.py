"""
AgriConnect AI - Agricultural Equipment Marketplace Routes
Create, browse, search, upload images, and manage real equipment listings in MongoDB.
"""

import re
from datetime import datetime, timezone
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status
from pydantic import BaseModel, Field
from beanie import PydanticObjectId

from app.core.security import get_current_user
from app.models.equipment import Equipment
from app.models.equipment_order import EquipmentOrder
from app.models.user import User
from app.services.reward_service import redeem_farmer_points
from app.services.notification_service import create_and_send_notification
from app.utils.file_upload import save_uploaded_image

router = APIRouter()


class EquipmentCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)
    category: str = Field(..., pattern="^(tractor|harvester|irrigation|sprayer|tools|seeds|fertilizer|other)$")
    brand: Optional[str] = Field(None, max_length=100)
    condition: str = Field(default="used", pattern="^(new|used|refurbished)$")
    price: float = Field(..., gt=0)
    negotiable: bool = True
    discount_percent: float = Field(default=0.0, ge=0, le=90)
    is_company_offer: bool = False
    sponsor_company: Optional[str] = Field(None, max_length=150)
    reward_points_discount: int = Field(default=0, ge=0)
    location: Optional[str] = Field(None, max_length=250)
    contact_phone: Optional[str] = Field(None, max_length=20)


class EquipmentResponse(BaseModel):
    id: str
    seller_id: str
    seller_name: str
    name: str
    description: Optional[str] = None
    category: str
    brand: Optional[str] = None
    condition: str
    price: float
    negotiable: bool
    discount_percent: float = 0.0
    is_company_offer: bool = False
    sponsor_company: Optional[str] = None
    reward_points_discount: int = 0
    images: List[str] = Field(default_factory=list)
    location: Optional[str] = None
    contact_phone: Optional[str] = None
    status: str
    created_at: datetime
    updated_at: datetime


def serialize_equipment(e: Equipment) -> EquipmentResponse:
    return EquipmentResponse(
        id=str(e.id),
        seller_id=e.seller_id,
        seller_name=e.seller_name,
        name=e.name,
        description=e.description,
        category=e.category,
        brand=e.brand,
        condition=e.condition,
        price=e.price,
        negotiable=e.negotiable,
        discount_percent=getattr(e, "discount_percent", 0.0) or 0.0,
        is_company_offer=getattr(e, "is_company_offer", False) or False,
        sponsor_company=getattr(e, "sponsor_company", None),
        reward_points_discount=getattr(e, "reward_points_discount", 0) or 0,
        images=e.images or [],
        location=e.location,
        contact_phone=e.contact_phone,
        status=e.status,
        created_at=e.created_at,
        updated_at=e.updated_at,
    )


@router.post("/", response_model=EquipmentResponse, status_code=status.HTTP_201_CREATED)
async def create_equipment_listing(
    payload: EquipmentCreateRequest,
    current_user: User = Depends(get_current_user),
):
    """Create a real agricultural equipment listing."""
    now = datetime.now(timezone.utc)
    eq = Equipment(
        seller_id=str(current_user.id),
        seller_name=current_user.business_name or current_user.full_name,
        name=payload.name.strip(),
        description=payload.description,
        category=payload.category,
        brand=payload.brand,
        condition=payload.condition,
        price=payload.price,
        negotiable=payload.negotiable,
        discount_percent=payload.discount_percent,
        is_company_offer=payload.is_company_offer,
        sponsor_company=payload.sponsor_company,
        reward_points_discount=payload.reward_points_discount,
        location=payload.location or current_user.district or current_user.farm_address,
        contact_phone=payload.contact_phone or current_user.phone,
        status="available",
        created_at=now,
        updated_at=now,
    )
    await eq.insert()
    return serialize_equipment(eq)


@router.post("/{equipment_id}/images", response_model=EquipmentResponse)
async def upload_equipment_images(
    equipment_id: str,
    files: List[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
):
    """Upload images for an equipment listing owned by the current user."""
    try:
        eq = await Equipment.get(PydanticObjectId(equipment_id))
    except Exception:
        eq = None
    if not eq:
        raise HTTPException(status_code=404, detail="Equipment listing not found.")
    if eq.seller_id != str(current_user.id) and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Unauthorized.")

    urls = []
    for f in files[:5]:
        urls.append(await save_uploaded_image(f, "equipment"))
    eq.images = (eq.images or []) + urls
    eq.updated_at = datetime.now(timezone.utc)
    await eq.save()
    return serialize_equipment(eq)


@router.get("/", response_model=List[EquipmentResponse])
async def list_equipment(
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    condition: Optional[str] = Query(None),
    max_price: Optional[float] = Query(None, ge=0),
):
    """Browse agricultural equipment listings from MongoDB."""
    query = {"status": "available"}
    if category and category != "all":
        query["category"] = category
    if condition and condition != "all":
        query["condition"] = condition
    if max_price is not None:
        query["price"] = {"$lte": max_price}
    if search:
        regex = {"$regex": re.escape(search.strip()), "$options": "i"}
        query["$or"] = [
            {"name": regex},
            {"brand": regex},
            {"description": regex},
            {"location": regex},
        ]
    items = await Equipment.find(query).sort("-created_at").to_list()
    return [serialize_equipment(e) for e in items]


@router.delete("/{equipment_id}")
async def delete_equipment(
    equipment_id: str,
    current_user: User = Depends(get_current_user),
):
    """Remove an equipment listing (owner or admin)."""
    try:
        eq = await Equipment.get(PydanticObjectId(equipment_id))
    except Exception:
        eq = None
    if not eq:
        raise HTTPException(status_code=404, detail="Equipment listing not found.")
    if eq.seller_id != str(current_user.id) and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Unauthorized.")
    await eq.delete()
    return {"success": True, "message": "Equipment listing removed."}


class EquipmentOrderCreateRequest(BaseModel):
    quantity: int = Field(default=1, ge=1, le=50)
    delivery_address: str = Field(..., min_length=3, max_length=300)
    redeem_points: bool = Field(default=False)


def _serialize_order(o: EquipmentOrder) -> dict:
    return {
        "id": str(o.id),
        "equipment_id": o.equipment_id,
        "equipment_name": o.equipment_name,
        "category": o.category,
        "buyer_id": o.buyer_id,
        "buyer_name": o.buyer_name,
        "seller_id": o.seller_id,
        "seller_name": o.seller_name,
        "quantity": o.quantity,
        "unit_price": o.unit_price,
        "discount_percent": o.discount_percent,
        "reward_points_used": o.reward_points_used,
        "reward_discount_inr": o.reward_discount_inr,
        "total_amount": o.total_amount,
        "delivery_address": o.delivery_address,
        "tracking_status": o.tracking_status,
        "tracking_number": o.tracking_number,
        "created_at": o.created_at.isoformat(),
        "updated_at": o.updated_at.isoformat(),
    }


@router.post("/{equipment_id}/order", status_code=status.HTTP_201_CREATED)
async def place_equipment_order(
    equipment_id: str,
    payload: EquipmentOrderCreateRequest,
    current_user: User = Depends(get_current_user),
):
    """Place an equipment/seeds/fertilizer order with optional reward-point discount."""
    try:
        eq = await Equipment.get(PydanticObjectId(equipment_id))
    except Exception:
        eq = None
    if not eq or eq.status != "available":
        raise HTTPException(status_code=404, detail="Equipment item not found or unavailable.")

    discounted_unit = round(eq.price * (1.0 - (eq.discount_percent or 0.0) / 100.0), 2)
    subtotal = round(discounted_unit * payload.quantity, 2)

    points_used = 0
    reward_discount = 0.0
    if payload.redeem_points and eq.reward_points_discount > 0:
        if current_user.role != "farmer":
            raise HTTPException(status_code=400, detail="Only farmers can redeem loyalty reward points.")
        await redeem_farmer_points(
            str(current_user.id),
            eq.reward_points_discount,
            f"Equipment discount: {eq.name}",
        )
        points_used = eq.reward_points_discount
        reward_discount = min(float(points_used), round(subtotal * 0.5, 2))

    total_amount = max(0.0, round(subtotal - reward_discount, 2))
    now = datetime.now(timezone.utc)
    tracking_number = f"AGR-EQ-{str(eq.id)[-4:].upper()}-{int(now.timestamp()) % 100000:05d}"

    order = EquipmentOrder(
        equipment_id=str(eq.id),
        equipment_name=eq.name,
        category=eq.category,
        buyer_id=str(current_user.id),
        buyer_name=current_user.full_name,
        seller_id=eq.seller_id,
        seller_name=eq.seller_name,
        quantity=payload.quantity,
        unit_price=discounted_unit,
        discount_percent=eq.discount_percent or 0.0,
        reward_points_used=points_used,
        reward_discount_inr=reward_discount,
        total_amount=total_amount,
        delivery_address=payload.delivery_address.strip(),
        tracking_status="confirmed",
        tracking_number=tracking_number,
        created_at=now,
        updated_at=now,
    )
    await order.insert()

    await create_and_send_notification(
        user_id=str(current_user.id),
        title="Equipment Order Confirmed",
        message=f"Order {tracking_number} for {eq.name} (₹{total_amount:,.2f}) is confirmed.",
        notif_type="equipment",
        reference_id=str(order.id),
    )
    return _serialize_order(order)


@router.get("/orders/me")
async def get_my_equipment_orders(current_user: User = Depends(get_current_user)):
    """Return the authenticated user's equipment purchase history and tracking status."""
    orders = (
        await EquipmentOrder.find(EquipmentOrder.buyer_id == str(current_user.id))
        .sort("-created_at")
        .to_list()
    )
    return [_serialize_order(o) for o in orders]


@router.put("/orders/{order_id}/advance")
async def advance_equipment_order_status(
    order_id: str,
    current_user: User = Depends(get_current_user),
):
    """Advance equipment order tracking status (confirmed -> packed -> shipped -> delivered)."""
    try:
        order = await EquipmentOrder.get(PydanticObjectId(order_id))
    except Exception:
        order = None
    if not order:
        raise HTTPException(status_code=404, detail="Equipment order not found.")
    if order.buyer_id != str(current_user.id) and order.seller_id != str(current_user.id) and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Unauthorized.")

    flow = ["confirmed", "packed", "shipped", "delivered"]
    idx = flow.index(order.tracking_status) if order.tracking_status in flow else 0
    if idx < len(flow) - 1:
        order.tracking_status = flow[idx + 1]
        order.updated_at = datetime.now(timezone.utc)
        await order.save()
    return _serialize_order(order)

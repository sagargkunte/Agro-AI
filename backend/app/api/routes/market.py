"""
AgriConnect AI - Market Intelligence & ML Forecasting Routes
"""

import math
import re
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from app.core.security import get_current_user
from app.models.market_price import MarketPrice
from app.models.user import User
from app.services.market.market_data_service import (
    fetch_realtime_agmarknet_prices,
    sync_agmarknet_from_datagov,
    import_agmarknet_csv_bytes,
)
from app.services.ml.price_predictor import (
    analyze_crop_market_and_predict,
    get_crop_price_reference,
    rank_market_options,
)

router = APIRouter()


class MarketRecommendationRequest(BaseModel):
    crop_name: str = Field(..., min_length=1)
    days_ahead: int = Field(default=7, ge=1, le=14)
    # Keys can be the returned market label or market name; values are farmer-supplied INR/quintal.
    transport_costs_per_quintal: dict[str, float] = Field(default_factory=dict)
    origin_lat: Optional[float] = None
    origin_lon: Optional[float] = None


@router.get("/prices")
async def get_market_prices(
    crop_name: Optional[str] = Query(None),
    state: Optional[str] = Query(None),
    live: bool = Query(False),
    limit: int = Query(1000, ge=1, le=2000),
):
    """Retrieve stored real agricultural market prices, optionally fetching live Agmarknet data first."""
    live_sync = None
    if live:
        live_sync = await fetch_realtime_agmarknet_prices(
            crop_name=crop_name,
            state=state,
            limit=min(limit, 100),
        )
    query = {}
    if crop_name:
        query["crop_name"] = {"$regex": re.escape(crop_name.strip()), "$options": "i"}
    if state:
        query["state"] = {"$regex": re.escape(state.strip()), "$options": "i"}

    collection = MarketPrice.get_motor_collection()
    records = await MarketPrice.find(query).sort("-fetched_at").limit(limit).to_list()
    latest_updated = records[0].fetched_at.isoformat() if records else None
    crops = sorted(await collection.distinct("crop_name", query))
    total_count = await collection.count_documents(query)

    return {
        "count": total_count,
        "records_returned": len(records),
        "latest_updated_at": latest_updated,
        "live_sync": live_sync,
        "available_crops": crops,
        "records": [
            {
                "id": str(r.id),
                "crop_name": r.crop_name,
                "commodity_group": r.commodity_group,
                "market_name": r.market_name,
                "district": r.district,
                "state": r.state,
                "min_price": r.min_price,
                "max_price": r.max_price,
                "modal_price": r.modal_price,
                "price": r.price,
                "msp_price": r.msp_price,
                "arrival_metric_tonnes": r.arrival_metric_tonnes,
                "demand_metric": r.demand_metric,
                "transport_cost_per_quintal_inr": r.transport_cost_per_quintal_inr,
                "unit": r.unit,
                "source": r.source,
                "price_date": r.price_date,
                "fetched_at": r.fetched_at,
            }
            for r in records
        ],
    }


@router.post("/sync")
async def sync_external_market_prices(
    commodity: Optional[str] = Query(None),
    state: Optional[str] = Query("Karnataka"),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
):
    """Fetch real mandi prices from data.gov.in Agmarknet API and store in MongoDB."""
    return await sync_agmarknet_from_datagov(
        commodity=commodity, state=state, limit=limit
    )


@router.post("/import-csv")
async def import_market_csv(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Upload an official Agmarknet/eNAM CSV export into MongoDB."""
    content = await file.read()
    return await import_agmarknet_csv_bytes(content, source_label=f"Uploaded market CSV ({file.filename})")


@router.get("/predict")
async def predict_crop_price(
    crop_name: str = Query(..., min_length=1),
    days_ahead: int = Query(7, ge=1, le=14),
    expected_price: Optional[float] = Query(None, gt=0),
):
    """Forecast prices/arrivals and optionally compare a farmer's expected price."""
    return await analyze_crop_market_and_predict(
        crop_name=crop_name,
        days_ahead=days_ahead,
        expected_price=expected_price,
    )


@router.get("/benchmark")
async def get_listing_price_benchmark(
    crop_name: str = Query(..., min_length=1),
    expected_price: float = Query(..., gt=0),
    state: Optional[str] = Query(None),
    district: Optional[str] = Query(None),
):
    """Compare a listing's asking price with stored, location-scoped market prices."""
    return await get_crop_price_reference(
        crop_name=crop_name,
        expected_price=expected_price,
        state=state,
        district=district,
    )


@router.post("/recommend")
async def recommend_market(request: MarketRecommendationRequest):
    """Rank named markets by forecast price minus supplied transport costs."""
    if any(
        value < 0 or not math.isfinite(value)
        for value in request.transport_costs_per_quintal.values()
    ):
        raise HTTPException(
            status_code=422,
            detail="Transport costs must be finite, non-negative INR/quintal values.",
        )
    return await rank_market_options(
        crop_name=request.crop_name,
        transport_costs_per_quintal=request.transport_costs_per_quintal,
        days_ahead=request.days_ahead,
        origin_lat=request.origin_lat,
        origin_lon=request.origin_lon,
    )

"""
AgriConnect AI - Real Agricultural Market Data Service
Fetches genuine mandi prices from data.gov.in (Agmarknet open dataset resource)
when DATA_GOV_API_KEY is configured, or ingests verified Agmarknet CSV exports.
NEVER fabricates or hardcodes market prices.
"""

import csv
import io
import math
import re
from datetime import datetime, timezone
from typing import Optional
import httpx
from fastapi import HTTPException, status
from pymongo import UpdateOne

from app.core.config import settings
from app.models.market_price import MarketPrice

# Official data.gov.in Agmarknet daily commodity price resource ID
DATA_GOV_AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070"
DATA_GOV_URL = f"https://api.data.gov.in/resource/{DATA_GOV_AGMARKNET_RESOURCE_ID}"
TGK_AGRO_LIVE_URL = "https://tgkagro.com/prices/live_prices.json"


def _parse_float(val) -> Optional[float]:
    try:
        if val is None or str(val).strip() == "":
            return None
        parsed = float(str(val).replace(",", "").strip())
        return parsed if math.isfinite(parsed) else None
    except Exception:
        return None


def _parse_date(val: str) -> Optional[datetime]:
    if not val:
        return None
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(val.strip(), fmt).replace(tzinfo=timezone.utc)
        except Exception:
            continue
    return None


async def sync_agmarknet_from_datagov(
    commodity: Optional[str] = None,
    state: Optional[str] = "Karnataka",
    limit: int = 50,
) -> dict:
    """
    Fetch real-time mandi price records from data.gov.in Agmarknet API.
    Requires DATA_GOV_API_KEY in backend/.env (free registration on data.gov.in).
    """
    api_key = settings.DATA_GOV_API_KEY.strip()
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "External market API unavailable: DATA_GOV_API_KEY is not configured in backend/.env. "
                "Get a free API key at https://data.gov.in/ or upload an official Agmarknet CSV dataset."
            ),
        )

    params = {
        "api-key": api_key,
        "format": "json",
        "limit": min(max(limit, 1), 200),
    }
    if state:
        params["filters[state]"] = state
    if commodity:
        params["filters[commodity]"] = commodity

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(DATA_GOV_URL, params=params)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to reach data.gov.in Agmarknet API: {str(exc)}",
        )

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"data.gov.in API returned HTTP {resp.status_code}: {resp.text[:300]}",
        )

    data = resp.json()
    records = data.get("records") or []
    now = datetime.now(timezone.utc)
    inserted = 0

    for rec in records:
        crop = (rec.get("commodity") or "").strip()
        if not crop:
            continue
        modal_p = _parse_float(rec.get("modal_price"))
        min_p = _parse_float(rec.get("min_price"))
        max_p = _parse_float(rec.get("max_price"))
        if modal_p is None and min_p is None and max_p is None:
            continue

        mp = MarketPrice(
            crop_name=crop,
            market_name=(rec.get("market") or "").strip() or None,
            district=(rec.get("district") or "").strip() or None,
            state=(rec.get("state") or state or "").strip() or None,
            min_price=min_p,
            max_price=max_p,
            modal_price=modal_p,
            arrival_metric_tonnes=_parse_float(
                rec.get("arrival") or rec.get("arrival_quantity") or rec.get("arrivals")
            ),
            unit="quintal",
            source="data.gov.in (Agmarknet)",
            source_url=DATA_GOV_URL,
            fetched_at=now,
            price_date=_parse_date(rec.get("arrival_date", "")),
        )
        await mp.insert()
        inserted += 1

    return {
        "success": True,
        "source": "data.gov.in (Agmarknet)",
        "records_fetched": len(records),
        "records_saved": inserted,
        "fetched_at": now.isoformat(),
    }


async def _fetch_tgkagro_live_prices(crop_name: Optional[str] = None) -> dict:
    """
    Keyless public live Indian commodity price feed fallback (TGK Agro).
    Upserts live INR/quintal prices into MongoDB when data.gov.in is unavailable.
    """
    try:
        async with httpx.AsyncClient(
            timeout=10.0,
            follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0"},
        ) as client:
            resp = await client.get(TGK_AGRO_LIVE_URL)
        if resp.status_code >= 400:
            return {
                "live_fetched": False,
                "platform": "TGK Agro Live Feed",
                "records_fetched": 0,
                "error": f"TGK Agro returned HTTP {resp.status_code}",
            }
        payload = resp.json()
        items = payload.get("items") or []
    except Exception as exc:
        return {
            "live_fetched": False,
            "platform": "TGK Agro Live Feed",
            "records_fetched": 0,
            "error": str(exc),
        }

    now = datetime.now(timezone.utc)
    collection = MarketPrice.get_motor_collection()
    bulk_ops = []
    matched_count = 0
    needle = (crop_name or "").strip().lower()

    for item in items:
        name = (item.get("name") or "").strip()
        inr_price = _parse_float(item.get("inr_per_quintal"))
        if not name or inr_price is None:
            continue
        if needle and needle in name.lower():
            matched_count += 1
        price_date = _parse_date(item.get("as_of") or payload.get("last_reviewed") or "")
        document = {
            "crop_name": name,
            "commodity_group": item.get("grade") or None,
            "market_name": f"All-India ({item.get('markets', 0)} reporting markets)" if item.get("markets") else "All-India",
            "district": None,
            "state": "India",
            "modal_price": inr_price,
            "price": inr_price,
            "unit": "quintal",
            "source": "TGK Agro Live Feed",
            "source_url": TGK_AGRO_LIVE_URL,
            "fetched_at": now,
            "price_date": price_date,
        }
        selector = {
            "crop_name": name,
            "price_date": price_date,
            "source": "TGK Agro Live Feed",
        }
        bulk_ops.append(UpdateOne(selector, {"$set": document}, upsert=True))

    if bulk_ops:
        await collection.bulk_write(bulk_ops, ordered=False)

    return {
        "live_fetched": True,
        "platform": "TGK Agro Live Feed",
        "records_fetched": len(bulk_ops),
        "matched_records": matched_count,
        "fetched_at": now.isoformat(),
        "error": None,
    }


async def fetch_realtime_agmarknet_prices(
    crop_name: Optional[str] = None,
    state: Optional[str] = None,
    limit: int = 20,
) -> dict:
    """
    Fetch live mandi prices from data.gov.in (Agmarknet) when configured,
    falling back automatically to the keyless TGK Agro Live Feed when data.gov.in is unavailable.
    """
    api_key = settings.DATA_GOV_API_KEY.strip()
    if not api_key or "your-data-gov" in api_key:
        return await _fetch_tgkagro_live_prices(crop_name=crop_name)

    params = {
        "api-key": api_key,
        "format": "json",
        "limit": min(max(limit, 1), 100),
    }
    if state and state.strip():
        params["filters[state]"] = state.strip()
    if crop_name and crop_name.strip():
        params["filters[commodity]"] = crop_name.strip()

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(DATA_GOV_URL, params=params)
        if resp.status_code >= 400:
            return await _fetch_tgkagro_live_prices(crop_name=crop_name)
        records = resp.json().get("records") or []
    except Exception:
        return await _fetch_tgkagro_live_prices(crop_name=crop_name)

    now = datetime.now(timezone.utc)
    collection = MarketPrice.get_motor_collection()
    bulk_ops = []
    for rec in records:
        crop = (rec.get("commodity") or "").strip()
        if not crop:
            continue
        modal_p = _parse_float(rec.get("modal_price"))
        min_p = _parse_float(rec.get("min_price"))
        max_p = _parse_float(rec.get("max_price"))
        if modal_p is None and min_p is None and max_p is None:
            continue

        market_name = (rec.get("market") or "").strip() or None
        district = (rec.get("district") or "").strip() or None
        rec_state = (rec.get("state") or state or "").strip() or None
        price_date = _parse_date(rec.get("arrival_date", ""))
        document = {
            "crop_name": crop,
            "market_name": market_name,
            "district": district,
            "state": rec_state,
            "min_price": min_p,
            "max_price": max_p,
            "modal_price": modal_p,
            "arrival_metric_tonnes": _parse_float(
                rec.get("arrival") or rec.get("arrival_quantity") or rec.get("arrivals")
            ),
            "unit": "quintal",
            "source": "data.gov.in (Agmarknet)",
            "source_url": DATA_GOV_URL,
            "fetched_at": now,
            "price_date": price_date,
        }
        selector = {
            "crop_name": crop,
            "price_date": price_date,
            "source": "data.gov.in (Agmarknet)",
            "market_name": market_name,
            "district": district,
            "state": rec_state,
        }
        bulk_ops.append(UpdateOne(selector, {"$set": document}, upsert=True))

    if bulk_ops:
        await collection.bulk_write(bulk_ops, ordered=False)

    return {
        "live_fetched": True,
        "platform": "data.gov.in (Agmarknet)",
        "records_fetched": len(bulk_ops),
        "fetched_at": now.isoformat(),
        "error": None,
    }


async def import_agmarknet_csv_bytes(csv_bytes: bytes, source_label: str = "Agmarknet CSV") -> dict:
    """Import Agmarknet records or commodity-level price/arrival CSV exports."""
    text = csv_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file has no header row.")

    # Normalize header keys lowercase
    now = datetime.now(timezone.utc)
    inserted = 0
    updated = 0
    skipped = 0
    synthetic_rows = 0
    collection = MarketPrice.get_motor_collection()
    bulk_ops = []

    async def _flush_bulk():
        nonlocal inserted, updated
        if not bulk_ops:
            return
        res = await collection.bulk_write(bulk_ops, ordered=False)
        inserted += res.upserted_count
        updated += res.matched_count
        bulk_ops.clear()

    def normalized_row(raw_row):
        return {
            re.sub(r"[^a-z0-9]+", " ", key.lower()).strip(): (value or "").strip()
            for key, value in raw_row.items()
            if key
        }

    def first_value(row, *keys):
        for key in keys:
            value = row.get(key)
            if value not in (None, ""):
                return value
        return None

    for raw_row in reader:
        row = normalized_row(raw_row)
        crop = first_value(row, "commodity", "crop name", "crop")
        if not crop:
            skipped += 1
            continue

        # Keep a source's direct price separate from min/max/modal prices.
        modal_raw = first_value(row, "modal price", "modal price rs quintal", "modal")
        min_raw = first_value(row, "min price", "min price rs quintal", "min")
        max_raw = first_value(row, "max price", "max price rs quintal", "max")
        direct_price_raw = first_value(
            row,
            "price",
            "national aggregate price",
            "national price",
            "market price",
        ) or next(
            (
                value
                for key, value in row.items()
                if (key.startswith("price ") or key.endswith(" aggregate price"))
                and "msp" not in key
                and not key.startswith(("min ", "max ", "modal "))
                and value
            ),
            None,
        )
        msp_raw = next((value for key, value in row.items() if "msp" in key and value), None)
        arrival_raw = first_value(
            row,
            "arrival qty tonnes",
            "arrival qty",
            "arrival quantity",
            "national arrival qty mt",
            "national arrival qty",
            "arrival qty mt",
            "arrivals",
            "arrival",
        ) or next(
            (value for key, value in row.items() if "arrival" in key and "date" not in key and value),
            None,
        )
        modal_p = _parse_float(modal_raw)
        min_p = _parse_float(min_raw)
        max_p = _parse_float(max_raw)
        direct_price = _parse_float(direct_price_raw)
        msp_price = _parse_float(msp_raw)
        arrival = _parse_float(arrival_raw)
        demand = _parse_float(first_value(
            row,
            "demand qty quintal",
            "demand quantity quintal",
            "demand qty",
            "demand quantity",
        ))
        transport_cost = _parse_float(first_value(
            row,
            "transport cost per quintal inr",
            "transport cost per quintal",
            "transport cost",
        ))
        if (
            modal_p is None
            and min_p is None
            and max_p is None
            and direct_price is None
            and arrival is None
            and msp_price is None
            and demand is None
        ):
            skipped += 1
            continue

        price_date = _parse_date(
            first_value(row, "arrival date", "date", "price date") or ""
        )
        if price_date is None:
            skipped += 1
            continue

        market_name = first_value(row, "market", "market name")
        district = row.get("district") or None
        state = row.get("state") or None
        unit_raw = row.get("unit") or "quintal"
        unit = "quintal" if "quintal" in unit_raw.lower() else unit_raw
        commodity_group = first_value(row, "commodity group")
        variety = first_value(row, "variety")
        grade = first_value(row, "grade")
        market_lat = _parse_float(first_value(row, "market lat", "latitude", "lat"))
        market_lon = _parse_float(first_value(row, "market lon", "longitude", "lon", "lng"))
        rainfall_mm = _parse_float(first_value(row, "rainfall mm", "rainfall"))
        if not modal_p and min_p is not None and max_p is not None:
            modal_p = (min_p + max_p) / 2
        row_origin = (row.get("data origin") or "").lower()
        is_synth_flag = (row.get("is synthetic") or "").lower() in ("true", "1", "yes")
        is_synthetic_row = ("synthetic_demo" in row_origin) or is_synth_flag
        row_source = (
            "Synthetic demo data (not real market data)"
            if is_synthetic_row
            else source_label
        )
        if is_synthetic_row:
            synthetic_rows += 1
        document = {
            "crop_name": crop,
            "commodity_group": commodity_group,
            "variety": variety,
            "grade": grade,
            "market_name": market_name,
            "district": district,
            # A blank location in the supplied commodity series means unknown,
            # not the old schema's default state of Karnataka.
            "state": state,
            "market_lat": market_lat,
            "market_lon": market_lon,
            "rainfall_mm": rainfall_mm,
            "min_price": min_p,
            "max_price": max_p,
            "modal_price": modal_p,
            "price": direct_price,
            "msp_price": msp_price,
            "arrival_metric_tonnes": arrival,
            "demand_metric": demand,
            "transport_cost_per_quintal_inr": transport_cost,
            "unit": unit,
            "source": row_source,
            "fetched_at": now,
            "price_date": price_date,
        }
        selector = {
            "crop_name": crop,
            "price_date": price_date,
            "source": row_source,
            "market_name": market_name,
            "district": district,
            "state": state,
        }
        bulk_ops.append(UpdateOne(selector, {"$set": document}, upsert=True))
        if len(bulk_ops) >= 1000:
            await _flush_bulk()

    await _flush_bulk()

    if inserted == 0:
        if updated == 0:
            raise HTTPException(
                status_code=400,
                detail="No valid dated market rows found. Expected commodity/crop, date, and at least one price or arrival value.",
            )

    return {
        "success": True,
        "source": (
            "Synthetic demo data (not real market data)"
            if synthetic_rows
            else source_label
        ),
        "synthetic_records": synthetic_rows,
        "records_saved": inserted,
        "records_updated": updated,
        "records_skipped": skipped,
        "fetched_at": now.isoformat(),
    }

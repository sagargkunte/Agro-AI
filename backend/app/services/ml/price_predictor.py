"""Market forecasting from dated observed prices and arrivals.

The model forecasts one commodity at a time.  It uses only information dated
before each prediction and reports a Ridge model only when it beats simple
time-series baselines on a chronological holdout.
"""

import math
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Optional

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app.models.market_price import MarketPrice
from app.models.product import Product
from app.models.bid import Bid
from app.models.transaction import Transaction

MIN_TRAINING_RECORDS = 8
MIN_VALIDATED_RECORDS = 42
HOLDOUT_RECORDS = 7
VALIDATION_WINDOW_COUNT = 3
MODEL_SELECTION_MARGIN = 0.10
LAG_COUNT = 7


def _observed_value(document, field: str) -> Optional[float]:
    value = getattr(document, field, None)
    if value is None and field == "price":
        value = getattr(document, "modal_price", None)
        if value is None:
            low = getattr(document, "min_price", None)
            high = getattr(document, "max_price", None)
            if low is not None and high is not None:
                value = (low + high) / 2
            else:
                value = low if low is not None else high
    if value is None:
        return None
    value = float(value)
    return value if math.isfinite(value) and value >= 0 else None


def _daily_series(price_docs) -> list[dict]:
    """Collapse same-day market records without inventing missing observations."""
    by_date = defaultdict(list)
    for doc in price_docs:
        dt = doc.price_date or doc.fetched_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        day = dt.astimezone(timezone.utc).date()
        by_date[day].append(doc)

    series = []
    for day, docs in sorted(by_date.items()):
        prices = [value for value in (_observed_value(d, "price") for d in docs) if value is not None]
        arrivals = [
            value
            for value in (_observed_value(d, "arrival_metric_tonnes") for d in docs)
            if value is not None
        ]
        demand_values = [
            value
            for value in (_observed_value(d, "demand_metric") for d in docs)
            if value is not None
        ]
        msps = [
            value
            for value in (_observed_value(d, "msp_price") for d in docs)
            if value is not None
        ]
        series.append(
            {
                "date": datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc),
                # Prices are averaged across reported markets for that day.
                "price": float(np.mean(prices)) if prices else None,
                # Arrivals are quantities, so market-level values are summed.
                "arrival": float(sum(arrivals)) if arrivals else None,
                "demand": float(sum(demand_values)) if demand_values else None,
                "msp": float(np.mean(msps)) if msps else None,
                "market_count": len(docs),
            }
        )
    return series


def _select_forecast_source(price_docs) -> tuple[list, Optional[str], str]:
    """Keep a commodity-level series separate from market-level observations."""
    by_source = defaultdict(list)
    for doc in price_docs:
        is_unlocated = not (doc.market_name or doc.district or doc.state)
        by_source[(is_unlocated, doc.source or "Unknown source")].append(doc)

    if not by_source:
        return [], None, "unavailable"

    def source_score(items):
        valid_dates = set()
        most_recent_record = datetime.min.replace(tzinfo=timezone.utc)
        most_recent_fetch = datetime.min.replace(tzinfo=timezone.utc)
        for doc in items:
            dt = doc.price_date or doc.fetched_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            if _observed_value(doc, "price") is not None or _observed_value(doc, "arrival_metric_tonnes") is not None:
                valid_dates.add(dt.date())
            if dt > most_recent_record:
                most_recent_record = dt
            fetched_at = doc.fetched_at
            if fetched_at and fetched_at.tzinfo is None:
                fetched_at = fetched_at.replace(tzinfo=timezone.utc)
            if fetched_at and fetched_at > most_recent_fetch:
                most_recent_fetch = fetched_at
        return len(valid_dates), most_recent_record, most_recent_fetch

    (is_unlocated, source), selected = max(
        by_source.items(),
        key=lambda item: (*source_score(item[1]), item[0][0]),
    )
    scope = "commodity-level series" if is_unlocated else "average across stored markets"
    return selected, source, scope


def _daily_bid_series(bids) -> list[dict]:
    """Build a daily, platform-only bid-count series; fill zero-bid days in range."""
    if not bids:
        return []
    counts = Counter()
    for bid in bids:
        dt = bid.created_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        counts[dt.astimezone(timezone.utc).date()] += 1
    first_day, last_day = min(counts), max(counts)
    rows = []
    current_day = first_day
    while current_day <= last_day:
        rows.append(
            {
                "date": datetime.combine(current_day, datetime.min.time(), tzinfo=timezone.utc),
                "bid_count": float(counts.get(current_day, 0)),
                "msp": None,
            }
        )
        current_day += timedelta(days=1)
    return rows


def _features(history: list[dict], target_date: datetime, target: str) -> Optional[list[float]]:
    valid = [row for row in history if row[target] is not None and row["date"] < target_date]
    if len(valid) < LAG_COUNT:
        return None

    latest = valid[-1]
    recent = valid[-LAG_COUNT:]
    elapsed = (target_date - history[0]["date"]).total_seconds() / 86400.0
    weekday_angle = 2 * math.pi * target_date.weekday() / 7
    # MSP is optional and absent for some crops (notably vegetables). Keep a
    # separate missing indicator instead of turning a missing MSP into a price.
    known_msp = [row["msp"] for row in history if row["msp"] is not None and row["date"] < target_date]
    msp_missing = 1.0 if not known_msp else 0.0
    msp = known_msp[-1] if known_msp else 0.0
    lags = [valid[-lag][target] for lag in (1, 2, 3, 7)]
    return [
        elapsed,
        math.sin(weekday_angle),
        math.cos(weekday_angle),
        (target_date - latest["date"]).total_seconds() / 86400.0,
        *lags,
        float(np.mean([row[target] for row in recent[-3:]])),
        float(np.mean([row[target] for row in recent])),
        float(np.std([row[target] for row in recent])),
        msp,
        msp_missing,
    ]


def _fit_ml_model(history: list[dict], target: str, model_kind: str = "Ridge Regression") -> Optional[object]:
    samples = []
    for index, row in enumerate(history):
        if row[target] is None:
            continue
        x = _features(history[:index], row["date"], target)
        if x is not None:
            samples.append((x, row[target]))
    if len(samples) < 2:
        return None
    if model_kind == "Gradient Boosting":
        model = GradientBoostingRegressor(
            n_estimators=60,
            max_depth=3,
            learning_rate=0.08,
            random_state=42,
        )
    else:
        model = make_pipeline(StandardScaler(), Ridge(alpha=3.0))
    model.fit(np.asarray([x for x, _ in samples]), np.asarray([y for _, y in samples]))
    return model


def _fit_ridge(history: list[dict], target: str) -> Optional[object]:
    return _fit_ml_model(history, target, "Ridge Regression")


def _baseline(
    history: list[dict], target: str, method: str, target_date: Optional[datetime] = None
) -> Optional[float]:
    values = [row[target] for row in history if row[target] is not None]
    if not values:
        return None
    if method == "7-observation mean":
        return float(np.mean(values[-7:]))
    if method == "7-day seasonal naive" and target_date is not None:
        seasonal_date = target_date - timedelta(days=7)
        seasonal_values = [
            row[target]
            for row in history
            if row[target] is not None and row["date"].date() == seasonal_date.date()
        ]
        if seasonal_values:
            return float(seasonal_values[-1])
    return float(values[-1])


def _mae(actual: list[float], predicted: list[float]) -> Optional[float]:
    if not actual:
        return None
    return float(np.mean(np.abs(np.asarray(actual) - np.asarray(predicted))))


def _simulate_forecast(
    model, history: list[dict], target: str, end_date: datetime, method: str
) -> dict[datetime, float]:
    """Forecast every day through a holdout without using holdout actuals."""
    simulated = list(history)
    results = {}
    if not simulated:
        return results
    current_date = simulated[-1]["date"] + timedelta(days=1)
    while current_date <= end_date:
        x = _features(simulated, current_date, target)
        if method == "Ridge Regression" and model is not None and x is not None:
            value = float(model.predict(np.asarray([x]))[0])
        else:
            value = _baseline(simulated, target, method, current_date)
        value = max(0.0, float(value or 0.0))
        results[current_date.date()] = value
        simulated.append({"date": current_date, target: value, "msp": simulated[-1].get("msp")})
        current_date += timedelta(days=1)
    return results


def _forecast_target(series: list[dict], target: str, days_ahead: int) -> dict:
    observed = [row for row in series if row[target] is not None]
    if len(observed) < MIN_TRAINING_RECORDS:
        return {
            "available": False,
            "records_count": len(observed),
            "reason": (
                f"Only {len(observed)} dated {target} observations are available; "
                f"at least {MIN_TRAINING_RECORDS} are needed for even a simple baseline forecast."
            ),
            "predictions": [],
        }

    first_validation_index = max(
        LAG_COUNT + 2,
        len(observed) - HOLDOUT_RECORDS * VALIDATION_WINDOW_COUNT,
    )
    validation_actual = {name: [] for name in ("Ridge Regression", "Gradient Boosting")}
    model_predictions = {name: [] for name in ("Ridge Regression", "Gradient Boosting")}
    baseline_predictions = {
        "last observed": [],
        "7-observation mean": [],
        "7-day seasonal naive": [],
    }
    model_prediction_count = {name: 0 for name in ("Ridge Regression", "Gradient Boosting")}
    validation_indices = range(first_validation_index, len(observed), HOLDOUT_RECORDS)
    for fold_start in validation_indices:
        train_history = observed[:fold_start]
        validation_rows = observed[fold_start:fold_start + HOLDOUT_RECORDS]
        if not validation_rows:
            continue
        validation_end = validation_rows[-1]["date"]
        ml_validations = {}
        if len(observed) >= MIN_VALIDATED_RECORDS:
            for ml_name in ("Ridge Regression", "Gradient Boosting"):
                ml_model = _fit_ml_model(train_history, target, ml_name)
                if ml_model is not None:
                    ml_validations[ml_name] = _simulate_forecast(
                        ml_model, train_history, target, validation_end, ml_name
                    )
        baseline_forecasts = {
            method: _simulate_forecast(None, train_history, target, validation_end, method)
            for method in baseline_predictions
        }
        for row in validation_rows:
            day = row["date"].date()
            actual = row[target]
            for ml_name, preds_by_day in ml_validations.items():
                if day in preds_by_day:
                    validation_actual[ml_name].append(actual)
                    model_predictions[ml_name].append(preds_by_day[day])
                    model_prediction_count[ml_name] += 1
            for method, predictions_by_day in baseline_forecasts.items():
                if day in predictions_by_day:
                    baseline_predictions[method].append((actual, predictions_by_day[day]))

    ml_maes = {
        ml_name: _mae(validation_actual[ml_name], model_predictions[ml_name])
        for ml_name in ("Ridge Regression", "Gradient Boosting")
    }
    baseline_scores = {
        method: _mae([actual for actual, _ in pairs], [prediction for _, prediction in pairs])
        for method, pairs in baseline_predictions.items()
    }
    baseline_method = min(
        ((name, score) for name, score in baseline_scores.items() if score is not None),
        key=lambda item: item[1],
        default=("last observed", None),
    )[0]
    baseline_mae = baseline_scores[baseline_method]
    mean_mae = baseline_scores.get("7-observation mean")
    if (
        mean_mae is not None
        and baseline_mae is not None
        and baseline_method != "7-observation mean"
        and baseline_mae >= mean_mae * (1 - MODEL_SELECTION_MARGIN)
    ):
        # Prefer the stable rolling mean when a small validation sample does
        # not show a meaningful gain from another simple baseline.
        baseline_method = "7-observation mean"
        baseline_mae = mean_mae

    best_ml_name = None
    best_ml_mae = None
    for ml_name, mae_val in ml_maes.items():
        if (
            len(observed) >= MIN_VALIDATED_RECORDS
            and model_prediction_count[ml_name] >= HOLDOUT_RECORDS * 2
            and mae_val is not None
            and (baseline_mae is None or mae_val < baseline_mae * (1 - MODEL_SELECTION_MARGIN))
        ):
            if best_ml_mae is None or mae_val < best_ml_mae:
                best_ml_name = ml_name
                best_ml_mae = mae_val

    if best_ml_name is not None:
        selected_method = best_ml_name
        model_mae = best_ml_mae
    else:
        selected_method = baseline_method
        model_mae = ml_maes.get("Ridge Regression")

    all_history = list(observed)
    full_model = (
        _fit_ml_model(all_history, target, selected_method)
        if selected_method in ("Ridge Regression", "Gradient Boosting")
        else None
    )
    predictions = []
    last_date = observed[-1]["date"]
    for step in range(1, min(max(days_ahead, 1), 14) + 1):
        future_date = last_date + timedelta(days=step)
        x = _features(all_history, future_date, target)
        if full_model is not None and x is not None:
            value = float(full_model.predict(np.asarray([x]))[0])
        else:
            value = _baseline(all_history, target, selected_method, future_date)
        value = max(0.0, float(value or 0.0))
        predictions.append((future_date, value))
        all_history.append({"date": future_date, target: value, "msp": observed[-1]["msp"]})

    return {
        "available": bool(predictions),
        "records_count": len(observed),
        "selected_method": selected_method,
        "validation_records": len(validation_actual),
        "note": (
            None
            if len(observed) >= MIN_VALIDATED_RECORDS
            else f"Only {len(observed)} observations; showing a baseline because {MIN_VALIDATED_RECORDS} are needed for three rolling 7-observation validation windows."
        ),
        "validation_mae": round(model_mae, 2) if model_mae is not None else None,
        "baseline_method": baseline_method,
        "baseline_mae": round(baseline_mae, 2) if baseline_mae is not None else None,
        "predictions": predictions,
    }


def _compare_expected_price(expected_price: float, series: list[dict], forecast: dict) -> dict:
    """Compare a farmer's ask with recent observed price percentiles and forecast."""
    observed = [row["price"] for row in series if row["price"] is not None][-30:]
    if len(observed) < MIN_TRAINING_RECORDS:
        return {
            "available": False,
            "reason": f"Only {len(observed)} recent price observations are available; {MIN_TRAINING_RECORDS} are needed for a reference band.",
        }

    lower, upper = np.percentile(observed, [25, 75]).tolist()
    if expected_price < lower:
        status = "low"
        advice = "This asking price is below the recent market reference band. Compare current bids before setting your minimum."
    elif expected_price > upper:
        status = "high"
        advice = "This asking price is above the recent market reference band. Check crop quality and current buyer bids before relying on it."
    else:
        status = "fair"
        advice = "This asking price falls within the recent market reference band."

    recent_average = float(np.mean(observed[-7:]))
    predicted_values = [value for _, value in forecast.get("predictions", [])]
    predicted_average = float(np.mean(predicted_values)) if predicted_values else None
    return {
        "available": True,
        "status": status,
        "expected_price": round(float(expected_price), 2),
        "unit": "INR/quintal",
        "recent_observations": len(observed),
        "recent_7_observation_average": round(recent_average, 2),
        "recent_reference_band": {
            "lower_25th_percentile": round(float(lower), 2),
            "upper_75th_percentile": round(float(upper), 2),
        },
        "predicted_average": round(predicted_average, 2) if predicted_average is not None else None,
        "difference_from_predicted": (
            round(float(expected_price - predicted_average), 2)
            if predicted_average is not None
            else None
        ),
        "advice": advice,
        "method_note": "Low/fair/high uses the 25th and 75th percentiles of the latest 30 observed prices. It is a reference, not a guaranteed sale price.",
    }


async def get_crop_price_reference(
    crop_name: str,
    expected_price: float,
    state: Optional[str] = None,
    district: Optional[str] = None,
) -> dict:
    """Return a recent, location-scoped price band for a live crop listing."""
    query = {
        "crop_name": {
            "$regex": f"^{re.escape(crop_name.strip())}$",
            "$options": "i",
        }
    }
    if state:
        query["state"] = {"$regex": f"^{re.escape(state.strip())}$", "$options": "i"}
    if district:
        query["district"] = {"$regex": f"^{re.escape(district.strip())}$", "$options": "i"}

    location_label = ", ".join(value for value in (district, state) if value) or "all available locations"
    docs = await MarketPrice.find(query).sort([("price_date", 1), ("fetched_at", 1)]).to_list()
    if not docs:
        return {
            "available": False,
            "crop_name": crop_name,
            "location": location_label,
            "reason": f"No stored market price records match {crop_name} in {location_label}.",
        }

    selected, source, scope = _select_forecast_source(docs)
    series = _daily_series(selected)
    forecast = _forecast_target(series, "price", 7)
    comparison = _compare_expected_price(expected_price, series, forecast)
    selected_location = (
        f"records in {location_label}"
        if state or district
        else scope
    )
    latest_date = max(
        (doc.price_date or doc.fetched_at for doc in selected),
        default=None,
    )
    return {
        "available": comparison.get("available", False),
        "crop_name": crop_name,
        "location": location_label,
        "expected_price_analysis": comparison,
        "forecast_source": source,
        "forecast_scope": selected_location,
        "latest_record_date": latest_date.isoformat() if latest_date else None,
        "reason": comparison.get("reason"),
    }


async def analyze_crop_market_and_predict(
    crop_name: str,
    days_ahead: int = 7,
    expected_price: Optional[float] = None,
) -> dict:
    """Forecast observed price and arrival series for a crop, with honest limits."""
    regex = {"$regex": f"^{re.escape(crop_name.strip())}$", "$options": "i"}
    price_docs = (
        await MarketPrice.find({"crop_name": regex})
        .sort([("price_date", 1), ("fetched_at", 1)])
        .to_list()
    )
    forecast_docs, forecast_source, forecast_scope = _select_forecast_source(price_docs)
    series = _daily_series(forecast_docs)

    # Retain platform activity as context, but do not confuse current bids with
    # a market-wide demand forecast. Arrival forecasts describe market supply.
    crop_products = await Product.find({"crop_name": regex}).to_list()
    active_listings = [
        product for product in crop_products if product.status in ("active", "bidding")
    ]
    all_listing_ids = [str(product.id) for product in crop_products]
    active_listing_ids = [str(product.id) for product in active_listings]
    bid_docs = (
        await Bid.find({"product_id": {"$in": all_listing_ids}}).sort([("created_at", 1)]).to_list()
        if all_listing_ids
        else []
    )
    active_bid_count = (
        await Bid.find({"product_id": {"$in": active_listing_ids}}).count()
        if active_listing_ids
        else 0
    )
    completed_txs = await Transaction.find(
        {"crop_name": regex, "status": "completed"}
    ).to_list()

    if not active_listings and not completed_txs:
        demand_signal = "Insufficient platform trading activity"
    else:
        bids_per_listing = active_bid_count / max(1, len(active_listings))
        if bids_per_listing >= 3 or len(completed_txs) >= 5:
            demand_signal = "High platform activity"
        elif bids_per_listing >= 1 or len(completed_txs) >= 1:
            demand_signal = "Moderate platform activity"
        else:
            demand_signal = "Low / early platform activity"

    price_forecast = _forecast_target(series, "price", days_ahead)
    arrival_forecast = _forecast_target(series, "arrival", days_ahead)
    market_demand_forecast = _forecast_target(series, "demand", days_ahead)
    expected_price_analysis = (
        _compare_expected_price(expected_price, series, price_forecast)
        if expected_price is not None
        else None
    )
    demand_series = _daily_bid_series(bid_docs)
    demand_forecast = _forecast_target(demand_series, "bid_count", days_ahead)
    latest_fetched_at = max((doc.fetched_at for doc in forecast_docs), default=None)
    historical = [
        {
            "date": row["date"].strftime("%Y-%m-%d"),
            "price": round(row["price"], 2) if row["price"] is not None else None,
            # Keep the existing property for clients still displaying modal prices.
            "modal_price": round(row["price"], 2) if row["price"] is not None else None,
            "min_price": None,
            "max_price": None,
            "msp_price": round(row["msp"], 2) if row["msp"] is not None else None,
            "arrival_metric_tonnes": round(row["arrival"], 2) if row["arrival"] is not None else None,
            "demand_qty_quintal": round(row["demand"], 2) if row.get("demand") is not None else None,
            "market": None,
            "source": forecast_source,
        }
        for row in series[-60:]
    ]

    by_market = defaultdict(list)
    market_transport_costs = {}
    for doc in price_docs:
        value = _observed_value(doc, "price")
        if value is None or not doc.market_name:
            continue
        label = f"{doc.market_name} ({doc.district or doc.state or 'location unavailable'})"
        by_market[label].append((doc.price_date or doc.fetched_at, value))
        if doc.transport_cost_per_quintal_inr is not None:
            market_transport_costs[label] = float(doc.transport_cost_per_quintal_inr)
    market_comparison = []
    for label, values in by_market.items():
        values.sort(key=lambda item: item[0])
        market_comparison.append(
            {
                "market": label,
                "avg_modal_price": round(float(np.mean([v for _, v in values])), 2),
                "latest_price": round(float(values[-1][1]), 2),
                "samples": len(values),
                "transport_cost_per_quintal_inr": market_transport_costs.get(label),
            }
        )
    market_comparison.sort(key=lambda item: item["latest_price"], reverse=True)

    price_points = price_forecast.get("predictions", [])
    rec = None
    price_trend = "unavailable"
    price_trend_change_percent = None
    if price_forecast.get("available") and price_points:
        recent_prices = [row["price"] for row in series if row["price"] is not None][-7:]
        recent_avg = float(np.mean(recent_prices)) if recent_prices else None
        forecast_avg = float(np.mean([value for _, value in price_points]))
        change = ((forecast_avg - recent_avg) / recent_avg * 100) if recent_avg else 0.0
        price_trend_change_percent = round(change, 2)
        price_trend = "rising" if change > 2.5 else "falling" if change < -2.5 else "stable"
        market_note = (
            f" Highest latest recorded market price: {market_comparison[0]['market']}."
            if market_comparison
            else " No market or location field was provided for this series."
        )
        if change > 2.5:
            rec = f"The selected forecast points upward by {change:.1f}% versus the recent 7-observation average.{market_note}"
        elif change < -2.5:
            rec = f"The selected forecast points downward by {abs(change):.1f}% versus the recent 7-observation average. Compare current offers before deciding when to sell.{market_note}"
        else:
            rec = f"The selected forecast is close to the recent 7-observation average.{market_note}"
        rec += " This is a short-horizon estimate from the available history, not a guaranteed price."

    reasons = [
        forecast["reason"]
        for forecast in (price_forecast, arrival_forecast)
        if not forecast.get("available")
    ]
    predictions = [
        {
            "date": dt.strftime("%Y-%m-%d"),
            "predicted_price": round(value, 2),
            "predicted_modal_price": round(value, 2),
            "method": price_forecast.get("selected_method"),
            "is_ml_prediction": price_forecast.get("selected_method") == "Ridge Regression",
        }
        for dt, value in price_points
    ]
    arrival_predictions = [
        {
            "date": dt.strftime("%Y-%m-%d"),
            "predicted_arrival_metric_tonnes": round(value, 2),
            "method": arrival_forecast.get("selected_method"),
        }
        for dt, value in arrival_forecast.get("predictions", [])
    ]
    market_demand_predictions = [
        {
            "date": dt.strftime("%Y-%m-%d"),
            "predicted_demand_qty_quintal": round(value, 2),
            "method": market_demand_forecast.get("selected_method"),
        }
        for dt, value in market_demand_forecast.get("predictions", [])
    ]
    recent_market_demand = [row["demand"] for row in series if row.get("demand") is not None][-7:]
    predicted_market_demand = [value for _, value in market_demand_forecast.get("predictions", [])]
    if not recent_market_demand or not predicted_market_demand:
        market_demand_signal = "Insufficient market demand history"
    else:
        demand_change_pct = (
            (float(np.mean(predicted_market_demand)) - float(np.mean(recent_market_demand)))
            / max(float(np.mean(recent_market_demand)), 1e-9)
            * 100
        )
        market_demand_signal = "rising" if demand_change_pct > 2.5 else "falling" if demand_change_pct < -2.5 else "stable"
    demand_predictions = [
        {
            "date": dt.strftime("%Y-%m-%d"),
            "predicted_daily_bids": int(round(value)),
            "method": demand_forecast.get("selected_method"),
        }
        for dt, value in demand_forecast.get("predictions", [])
    ]

    return {
        "crop_name": crop_name,
        "data_available": bool(series),
        "prediction_available": price_forecast.get("available", False),
        "reason": " ".join(reasons) if reasons else None,
        "price_forecast_reason": price_forecast.get("reason"),
        "arrival_forecast_reason": arrival_forecast.get("reason"),
        "expected_price_analysis": expected_price_analysis,
        "latest_data_updated_at": latest_fetched_at.isoformat() if latest_fetched_at else None,
        "records_count": price_forecast.get("records_count", 0),
        "arrival_records_count": arrival_forecast.get("records_count", 0),
        "forecast_source": forecast_source,
        "forecast_scope": forecast_scope,
        "model_info": (
            "Per-crop Ridge regression with date, lag, and rolling-average features. "
            "Selected only when it improves at least 10% on the best simple baseline across three recursive chronological holdouts."
        ),
        "price_validation": {
            key: price_forecast.get(key)
            for key in ("selected_method", "validation_records", "validation_mae", "baseline_method", "baseline_mae", "note")
        },
        "arrival_validation": {
            key: arrival_forecast.get(key)
            for key in ("selected_method", "validation_records", "validation_mae", "baseline_method", "baseline_mae", "note")
        },
        "market_demand_validation": {
            key: market_demand_forecast.get(key)
            for key in ("selected_method", "validation_records", "validation_mae", "baseline_method", "baseline_mae", "note")
        },
        "demand_validation": {
            key: demand_forecast.get(key)
            for key in ("selected_method", "validation_records", "validation_mae", "baseline_method", "baseline_mae", "note")
        },
        "historical_prices": historical,
        "market_comparison": market_comparison[:10],
        "market_recommendation_reason": (
            None
            if market_comparison
            else "This dataset contains national crop totals but no named markets or locations. A best-market ranking also needs per-market transport cost estimates."
        ),
        "demand_analysis": {
            "signal": demand_signal,
            "market_demand_signal": market_demand_signal,
            "market_demand_forecast_available": market_demand_forecast.get("available", False),
            "market_demand_method": market_demand_forecast.get("selected_method"),
            "active_listings": len(active_listings),
            "active_bids": active_bid_count,
            "completed_transactions": len(completed_txs),
            "note": "Bid-count forecasts measure activity on this platform only. They are not a forecast of total market demand.",
        },
        "predictions": predictions,
        "arrival_predictions": arrival_predictions,
        "market_demand_predictions": market_demand_predictions,
        "market_demand_history": [
            {
                "date": row["date"].strftime("%Y-%m-%d"),
                "demand_qty_quintal": round(row["demand"], 2),
            }
            for row in series[-60:]
            if row.get("demand") is not None
        ],
        "market_demand_forecast_reason": market_demand_forecast.get("reason"),
        "demand_history": [
            {"date": row["date"].strftime("%Y-%m-%d"), "daily_bids": int(row["bid_count"])}
            for row in demand_series[-60:]
        ],
        "demand_predictions": demand_predictions,
        "demand_forecast_reason": demand_forecast.get("reason"),
        "recommendation": rec,
        "price_trend": price_trend,
        "price_trend_change_percent": price_trend_change_percent,
    }


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometers between two lat/lon coordinates."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def rank_market_options(
    crop_name: str,
    transport_costs_per_quintal: dict[str, float],
    days_ahead: int = 7,
    origin_lat: Optional[float] = None,
    origin_lon: Optional[float] = None,
) -> dict:
    """Rank named markets by forecast price less transport cost (or gross price if none supplied)."""
    regex = {"$regex": f"^{re.escape(crop_name.strip())}$", "$options": "i"}
    docs = await MarketPrice.find({"crop_name": regex}).to_list()
    by_market = defaultdict(list)
    for doc in docs:
        if not doc.market_name:
            continue
        label = f"{doc.market_name} ({doc.district or doc.state or 'location unavailable'})"
        by_market[label].append(doc)

    if not by_market:
        return {
            "available": False,
            "ranked_markets": [],
            "reason": "The imported dataset has no market, district, or state values. Market ranking needs named local markets and transport cost estimates.",
        }

    ranked = []
    skipped_missing_cost = []
    skipped_short_history = []
    for label, market_docs in by_market.items():
        selected_docs, source, _ = _select_forecast_source(market_docs)
        market_series = _daily_series(selected_docs)
        forecast = _forecast_target(market_series, "price", days_ahead)
        if not forecast.get("available"):
            skipped_short_history.append(label)
            continue

        cost_basis = "farmer_supplied"
        cost = transport_costs_per_quintal.get(label)
        if cost is None:
            # Let callers key a cost by market name when they don't need to
            # distinguish same-named markets in different districts.
            cost = transport_costs_per_quintal.get(market_docs[0].market_name)
        if cost is None:
            # A dataset may include a clearly sourced per-market cost estimate.
            # Use the latest non-missing estimate when the caller did not override it.
            cost = next(
                (
                    float(doc.transport_cost_per_quintal_inr)
                    for doc in sorted(
                        market_docs,
                        key=lambda item: item.price_date or item.fetched_at,
                        reverse=True,
                    )
                    if doc.transport_cost_per_quintal_inr is not None
                ),
                None,
            )
            if cost is not None:
                cost_basis = "dataset_estimate"
        distance_km = None
        if cost is None and origin_lat is not None and origin_lon is not None:
            m_lat = next((d.market_lat for d in market_docs if d.market_lat is not None), None)
            m_lon = next((d.market_lon for d in market_docs if d.market_lon is not None), None)
            if m_lat is not None and m_lon is not None:
                distance_km = round(_haversine_km(origin_lat, origin_lon, m_lat, m_lon), 1)
                cost = round(distance_km * 1.8, 2)
                cost_basis = "estimated_distance"
        if cost is None:
            cost = 0.0
            cost_basis = "gross_price_no_transport_entered"

        predicted_values = [value for _, value in forecast["predictions"]]
        if not predicted_values:
            skipped_short_history.append(label)
            continue
        predicted_price = float(np.mean(predicted_values))
        ranked.append(
            {
                "market": label,
                "forecast_source": source,
                "predicted_average_price": round(predicted_price, 2),
                "transport_cost_per_quintal": round(float(cost), 2),
                "predicted_net_price": round(predicted_price - float(cost), 2),
                "cost_basis": cost_basis,
                "distance_km": distance_km,
                "unit": "INR/quintal",
                "forecast_method": forecast.get("selected_method"),
            }
        )
    ranked.sort(key=lambda item: item["predicted_net_price"], reverse=True)
    reason = None
    if not ranked:
        if skipped_missing_cost:
            reason = "Enter a transport cost per quintal for each market to rank net prices."
        elif skipped_short_history:
            reason = "Markets need at least 8 dated prices before they can receive a baseline forecast."
        else:
            reason = "No market has enough price and transport data for a ranking."
    return {
        "available": bool(ranked),
        "ranked_markets": ranked,
        "reason": reason,
        "skipped_missing_transport_cost": skipped_missing_cost,
        "skipped_insufficient_price_history": skipped_short_history,
    }

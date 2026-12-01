"""Unit tests for real-time market price lookup (data.gov.in Agmarknet + TGK Agro Live Feed fallback)."""

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.services.market.market_data_service import fetch_realtime_agmarknet_prices


@pytest.mark.asyncio
async def test_fetch_realtime_agmarknet_prices_falls_back_to_tgkagro_when_key_missing(monkeypatch):
    monkeypatch.setattr("app.services.market.market_data_service.settings.DATA_GOV_API_KEY", "")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "last_reviewed": "2026-11-30",
        "items": [
            {
                "name": "Raw Cotton (Kapas)",
                "grade": "Medium Staple",
                "inr_per_quintal": 7250,
                "markets": 42,
                "as_of": "2026-11-30",
            },
            {
                "name": "Toor (Arhar)",
                "grade": "FAQ",
                "inr_per_quintal": 9800,
                "markets": 31,
                "as_of": "2026-11-30",
            },
        ],
    }

    mock_client = AsyncMock()
    mock_client.get = AsyncMock(return_value=mock_response)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)

    mock_collection = MagicMock()
    mock_collection.bulk_write = AsyncMock(return_value=MagicMock())

    with (
        patch("app.services.market.market_data_service.httpx.AsyncClient", return_value=mock_client),
        patch("app.services.market.market_data_service.MarketPrice.get_motor_collection", return_value=mock_collection),
    ):
        res = await fetch_realtime_agmarknet_prices(crop_name="Cotton")

    assert res["live_fetched"] is True
    assert res["platform"] == "TGK Agro Live Feed"
    assert res["records_fetched"] == 2
    assert res["matched_records"] == 1
    mock_collection.bulk_write.assert_awaited_once()


@pytest.mark.asyncio
async def test_fetch_realtime_agmarknet_prices_handles_tgkagro_error(monkeypatch):
    monkeypatch.setattr("app.services.market.market_data_service.settings.DATA_GOV_API_KEY", "")

    mock_response = MagicMock()
    mock_response.status_code = 503

    mock_client = AsyncMock()
    mock_client.get = AsyncMock(return_value=mock_response)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)

    with patch("app.services.market.market_data_service.httpx.AsyncClient", return_value=mock_client):
        res = await fetch_realtime_agmarknet_prices(crop_name="Tomato")

    assert res["live_fetched"] is False
    assert res["platform"] == "TGK Agro Live Feed"
    assert res["records_fetched"] == 0


@pytest.mark.asyncio
async def test_fetch_realtime_agmarknet_prices_upserts_live_records(monkeypatch):
    monkeypatch.setattr("app.services.market.market_data_service.settings.DATA_GOV_API_KEY", "test-key")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "records": [
            {
                "commodity": "Tomato",
                "market": "Bengaluru",
                "district": "Bengaluru Urban",
                "state": "Karnataka",
                "min_price": "1200",
                "max_price": "1600",
                "modal_price": "1450",
                "arrival_date": "01/12/2026",
            }
        ]
    }

    mock_client = AsyncMock()
    mock_client.get = AsyncMock(return_value=mock_response)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)

    mock_collection = MagicMock()
    mock_collection.bulk_write = AsyncMock(return_value=MagicMock())

    with (
        patch("app.services.market.market_data_service.httpx.AsyncClient", return_value=mock_client),
        patch("app.services.market.market_data_service.MarketPrice.get_motor_collection", return_value=mock_collection),
    ):
        res = await fetch_realtime_agmarknet_prices(crop_name="Tomato", state="Karnataka")

    assert res["live_fetched"] is True
    assert res["platform"] == "data.gov.in (Agmarknet)"
    assert res["records_fetched"] == 1
    mock_collection.bulk_write.assert_awaited_once()

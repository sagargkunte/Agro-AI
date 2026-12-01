"""Unit tests for automated invoice and transaction report generation."""

from datetime import datetime, timezone
from types import SimpleNamespace

from app.services.reporting.invoice_service import (
    generate_transaction_invoice_pdf,
    generate_transaction_report_csv,
    generate_transaction_report_pdf,
)


def _sample_tx():
    return SimpleNamespace(
        id="674b1234567890abcdef1234",
        product_id="prod-1",
        bid_id="bid-1",
        farmer_id="farmer-1",
        buyer_id="buyer-1",
        crop_name="Tomato",
        quantity=10.0,
        unit="quintal",
        amount=14500.0,
        status="completed",
        razorpay_order_id="order_abc123",
        razorpay_payment_id="pay_xyz789",
        payment_method="wallet",
        reward_points_earned=145,
        created_at=datetime(2026, 11, 30, 10, 30, tzinfo=timezone.utc),
        completed_at=datetime(2026, 11, 30, 10, 35, tzinfo=timezone.utc),
    )


def test_generate_transaction_invoice_pdf_returns_valid_pdf():
    tx = _sample_tx()
    farmer = SimpleNamespace(full_name="Ramesh Kumar", district="Shivamogga", state="Karnataka")
    buyer = SimpleNamespace(full_name="FreshMart Traders", district="Bengaluru", state="Karnataka")

    pdf_bytes = generate_transaction_invoice_pdf(tx=tx, farmer=farmer, buyer=buyer)
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 500


def test_generate_transaction_report_csv_contains_trade_fields():
    tx = _sample_tx()
    party_names = {"farmer-1": "Ramesh Kumar", "buyer-1": "FreshMart Traders"}

    csv_bytes = generate_transaction_report_csv([tx], party_names)
    text = csv_bytes.decode("utf-8-sig")
    assert "AGRI-INV-20261130-EF1234" in text
    assert "Tomato" in text
    assert "14500.00" in text
    assert "Ramesh Kumar" in text
    assert "FreshMart Traders" in text


def test_generate_transaction_report_pdf_returns_valid_pdf():
    tx = _sample_tx()
    user = SimpleNamespace(id="farmer-1", full_name="Ramesh Kumar", role="farmer")
    party_names = {"farmer-1": "Ramesh Kumar", "buyer-1": "FreshMart Traders"}

    pdf_bytes = generate_transaction_report_pdf(
        transactions=[tx],
        user=user,
        party_names=party_names,
        status_filter="completed",
        crop_filter="Tomato",
        date_from="2026-11-01",
        date_to="2026-11-30",
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 500

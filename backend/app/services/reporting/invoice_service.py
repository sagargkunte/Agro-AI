"""
AgriConnect AI - Automated Invoice and Transaction Report Generation Service
"""

import csv
import io
from datetime import datetime, timezone
from typing import Optional

from fpdf import FPDF

from app.models.transaction import Transaction
from app.models.user import User


def _safe_text(value: Optional[object], fallback: str = "-") -> str:
    """Ensure text is Latin-1 safe for built-in PDF fonts."""
    if value is None:
        return fallback
    text = str(value).strip()
    if not text:
        return fallback
    return text.replace("₹", "INR ").encode("latin-1", "replace").decode("latin-1")


def _invoice_number(tx: Transaction) -> str:
    dt = tx.created_at or datetime.now(timezone.utc)
    suffix = str(tx.id)[-6:].upper() if tx.id else "000000"
    return f"AGRI-INV-{dt.strftime('%Y%m%d')}-{suffix}"


def _format_dt(dt: Optional[datetime]) -> str:
    if not dt:
        return "-"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def generate_transaction_invoice_pdf(
    tx: Transaction,
    farmer: Optional[User] = None,
    buyer: Optional[User] = None,
) -> bytes:
    """Generate a formatted PDF invoice / digital receipt for a single transaction."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    # Header Banner
    pdf.set_fill_color(22, 101, 52)
    pdf.rect(0, 0, 210, 32, "F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 18)
    pdf.set_xy(12, 8)
    pdf.cell(0, 8, "AgriConnect AI - Official Trade Invoice", ln=1)
    pdf.set_font("Helvetica", "", 10)
    pdf.set_x(12)
    pdf.cell(0, 6, "Direct Farmer-to-Market Trading & Digital Bidding Platform", ln=1)

    # Invoice Metadata
    pdf.set_text_color(30, 41, 59)
    pdf.set_xy(12, 40)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(95, 7, _safe_text(f"Invoice No: {_invoice_number(tx)}"), border=0)
    pdf.cell(0, 7, _safe_text(f"Status: {tx.status.upper()}"), border=0, ln=1, align="R")

    pdf.set_font("Helvetica", "", 10)
    pdf.set_x(12)
    pdf.cell(95, 6, _safe_text(f"Transaction ID: {tx.id}"), border=0)
    pdf.cell(0, 6, _safe_text(f"Issued: {_format_dt(tx.created_at)}"), border=0, ln=1, align="R")

    # Parties Section
    pdf.ln(6)
    pdf.set_fill_color(241, 245, 249)
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(92, 7, "SELLER (FARMER)", border=1, fill=True)
    pdf.cell(6, 7, "", border=0)
    pdf.cell(92, 7, "BUYER", border=1, fill=True, ln=1)

    farmer_name = getattr(farmer, "full_name", None) or getattr(farmer, "name", None) or f"Farmer ({tx.farmer_id})"
    buyer_name = getattr(buyer, "full_name", None) or getattr(buyer, "name", None) or f"Buyer ({tx.buyer_id})"
    farmer_loc = ", ".join(filter(None, [getattr(farmer, "district", None), getattr(farmer, "state", None)])) or "-"
    buyer_loc = ", ".join(filter(None, [getattr(buyer, "district", None), getattr(buyer, "state", None)])) or "-"

    pdf.set_font("Helvetica", "", 9.5)
    pdf.cell(92, 6, _safe_text(f"Name: {farmer_name}"), border="LR")
    pdf.cell(6, 6, "", border=0)
    pdf.cell(92, 6, _safe_text(f"Name: {buyer_name}"), border="LR", ln=1)

    pdf.cell(92, 6, _safe_text(f"Location: {farmer_loc}"), border="LRB")
    pdf.cell(6, 6, "", border=0)
    pdf.cell(92, 6, _safe_text(f"Location: {buyer_loc}"), border="LRB", ln=1)

    # Trade Line Items
    pdf.ln(8)
    pdf.set_fill_color(22, 101, 52)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(70, 8, "Crop / Produce", border=1, fill=True)
    pdf.cell(35, 8, "Quantity", border=1, fill=True, align="R")
    pdf.cell(42, 8, "Unit Rate (INR)", border=1, fill=True, align="R")
    pdf.cell(43, 8, "Total (INR)", border=1, fill=True, align="R", ln=1)

    unit_rate = tx.amount / tx.quantity if tx.quantity else tx.amount
    pdf.set_text_color(30, 41, 59)
    pdf.set_font("Helvetica", "", 10)
    pdf.cell(70, 9, _safe_text(tx.crop_name), border=1)
    pdf.cell(35, 9, _safe_text(f"{tx.quantity:g} {tx.unit}"), border=1, align="R")
    pdf.cell(42, 9, _safe_text(f"{unit_rate:,.2f}"), border=1, align="R")
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(43, 9, _safe_text(f"{tx.amount:,.2f}"), border=1, align="R", ln=1)

    # Payment & Rewards Summary
    pdf.ln(8)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(0, 7, "Payment & Settlement Details", ln=1)
    pdf.set_font("Helvetica", "", 10)
    details = [
        ("Payment Method", (tx.payment_method or "Pending").upper()),
        ("Razorpay Order ID", tx.razorpay_order_id or "-"),
        ("Razorpay Payment ID", tx.razorpay_payment_id or "-"),
        ("Completed At", _format_dt(tx.completed_at)),
        ("Farmer Reward Points Earned", f"+{tx.reward_points_earned} pts (Platform Loyalty Credit)"),
    ]
    for label, val in details:
        pdf.cell(62, 6.5, _safe_text(f"{label}:"), border=0)
        pdf.cell(0, 6.5, _safe_text(val), border=0, ln=1)

    # Footer
    pdf.ln(12)
    pdf.set_draw_color(203, 213, 225)
    pdf.line(12, pdf.get_y(), 198, pdf.get_y())
    pdf.ln(3)
    pdf.set_font("Helvetica", "I", 8.5)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(
        0,
        5,
        "This is a computer-generated digital trade invoice from AgriConnect AI. No physical signature required.",
        ln=1,
        align="C",
    )

    return bytes(pdf.output())


def generate_transaction_report_csv(
    transactions: list[Transaction],
    party_names: dict[str, str],
) -> bytes:
    """Generate a CSV transaction report for the filtered transactions."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Invoice_No",
            "Transaction_ID",
            "Created_At_UTC",
            "Completed_At_UTC",
            "Crop_Name",
            "Quantity",
            "Unit",
            "Unit_Rate_INR",
            "Total_Amount_INR",
            "Status",
            "Payment_Method",
            "Razorpay_Payment_ID",
            "Farmer_Name",
            "Buyer_Name",
            "Reward_Points_Earned",
        ]
    )
    for tx in transactions:
        unit_rate = tx.amount / tx.quantity if tx.quantity else tx.amount
        writer.writerow(
            [
                _invoice_number(tx),
                str(tx.id),
                _format_dt(tx.created_at),
                _format_dt(tx.completed_at),
                tx.crop_name,
                tx.quantity,
                tx.unit,
                f"{unit_rate:.2f}",
                f"{tx.amount:.2f}",
                tx.status,
                tx.payment_method or "",
                tx.razorpay_payment_id or "",
                party_names.get(tx.farmer_id, tx.farmer_id),
                party_names.get(tx.buyer_id, tx.buyer_id),
                tx.reward_points_earned,
            ]
        )
    return buffer.getvalue().encode("utf-8-sig")


def generate_transaction_report_pdf(
    transactions: list[Transaction],
    user: User,
    party_names: dict[str, str],
    status_filter: Optional[str] = None,
    crop_filter: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
) -> bytes:
    """Generate a formatted PDF transaction summary & audit report."""
    pdf = FPDF(orientation="L")
    pdf.set_auto_page_break(auto=True, margin=14)
    pdf.add_page()

    # Header
    pdf.set_fill_color(22, 101, 52)
    pdf.rect(0, 0, 297, 26, "F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 16)
    pdf.set_xy(10, 6)
    pdf.cell(0, 7, "AgriConnect AI - Automated Transaction Report", ln=1)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.set_x(10)
    user_label = getattr(user, "full_name", None) or getattr(user, "name", None) or str(user.id)
    pdf.cell(
        0,
        5,
        _safe_text(
            f"Generated for: {user_label} ({user.role.upper()})  |  Generated: {_format_dt(datetime.now(timezone.utc))}"
        ),
        ln=1,
    )

    # Filter summary & KPIs
    pdf.set_text_color(30, 41, 59)
    pdf.set_xy(10, 32)
    filters_desc = (
        f"Status: {status_filter or 'All'}  |  Crop: {crop_filter or 'All'}  |  "
        f"From: {date_from or '-'}  To: {date_to or '-'}"
    )
    pdf.set_font("Helvetica", "I", 9)
    pdf.cell(0, 6, _safe_text(filters_desc), ln=1)

    total_count = len(transactions)
    completed_txs = [t for t in transactions if t.status == "completed"]
    total_value = sum(t.amount for t in transactions)
    completed_value = sum(t.amount for t in completed_txs)
    total_points = sum(t.reward_points_earned for t in transactions)

    pdf.ln(2)
    pdf.set_fill_color(241, 245, 249)
    pdf.set_font("Helvetica", "B", 9.5)
    kpis = [
        f"Total Trades: {total_count}",
        f"Completed: {len(completed_txs)}",
        f"Total Volume: INR {total_value:,.2f}",
        f"Settled Volume: INR {completed_value:,.2f}",
        f"Reward Points: {total_points} pts",
    ]
    col_w = 55
    for idx, text in enumerate(kpis):
        pdf.cell(col_w, 8, _safe_text(text), border=1, fill=True, align="C", ln=1 if idx == len(kpis) - 1 else 0)

    # Table Header
    pdf.ln(6)
    pdf.set_fill_color(22, 101, 52)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 8.5)
    headers = [
        ("Date", 26),
        ("Invoice No", 42),
        ("Crop", 34),
        ("Qty", 24),
        ("Amount (INR)", 28),
        ("Status", 24),
        ("Method", 22),
        ("Farmer", 38),
        ("Buyer", 38),
    ]
    for idx, (label, width) in enumerate(headers):
        pdf.cell(width, 7, label, border=1, fill=True, ln=1 if idx == len(headers) - 1 else 0)

    pdf.set_text_color(30, 41, 59)
    pdf.set_font("Helvetica", "", 8)
    if not transactions:
        pdf.cell(276, 8, "No transactions matched the selected filters.", border=1, ln=1, align="C")
    else:
        for tx in transactions:
            dt_str = (tx.created_at or datetime.now(timezone.utc)).strftime("%Y-%m-%d")
            row_vals = [
                (dt_str, 26, "L"),
                (_invoice_number(tx), 42, "L"),
                (tx.crop_name[:18], 34, "L"),
                (f"{tx.quantity:g} {tx.unit[:6]}", 24, "R"),
                (f"{tx.amount:,.2f}", 28, "R"),
                (tx.status, 24, "L"),
                ((tx.payment_method or "-").upper(), 22, "L"),
                (party_names.get(tx.farmer_id, tx.farmer_id)[:20], 38, "L"),
                (party_names.get(tx.buyer_id, tx.buyer_id)[:20], 38, "L"),
            ]
            for idx, (val, width, align) in enumerate(row_vals):
                pdf.cell(width, 6.5, _safe_text(val), border=1, align=align, ln=1 if idx == len(row_vals) - 1 else 0)

    return bytes(pdf.output())

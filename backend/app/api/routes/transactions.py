"""
AgriConnect AI - Transaction History, Automated Invoice & Report Routes
"""

from datetime import datetime, timedelta, timezone
import re
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from beanie import PydanticObjectId

from app.core.security import get_current_user
from app.models.user import User
from app.models.transaction import Transaction
from app.schemas.payment import TransactionResponse
from app.services.reporting.invoice_service import (
    generate_transaction_invoice_pdf,
    generate_transaction_report_csv,
    generate_transaction_report_pdf,
)

router = APIRouter()


def serialize_transaction(tx: Transaction) -> TransactionResponse:
    return TransactionResponse(
        id=str(tx.id),
        product_id=tx.product_id,
        bid_id=tx.bid_id,
        farmer_id=tx.farmer_id,
        buyer_id=tx.buyer_id,
        crop_name=tx.crop_name,
        quantity=tx.quantity,
        unit=tx.unit,
        amount=tx.amount,
        status=tx.status,
        razorpay_order_id=tx.razorpay_order_id,
        razorpay_payment_id=tx.razorpay_payment_id,
        payment_method=tx.payment_method,
        reward_points_earned=tx.reward_points_earned,
        created_at=tx.created_at,
        completed_at=tx.completed_at,
    )


def _parse_iso_date(value: Optional[str], end_of_day: bool = False) -> Optional[datetime]:
    if not value or not value.strip():
        return None
    try:
        dt = datetime.strptime(value.strip(), "%Y-%m-%d").replace(tzinfo=timezone.utc)
        if end_of_day:
            dt = dt + timedelta(days=1) - timedelta(microseconds=1)
        return dt
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Invalid date '{value}'. Expected YYYY-MM-DD.")


async def _resolve_party_names(transactions: list[Transaction]) -> dict[str, str]:
    user_ids = {t.farmer_id for t in transactions} | {t.buyer_id for t in transactions}
    oids = []
    for uid in user_ids:
        try:
            oids.append(PydanticObjectId(uid))
        except Exception:
            continue
    if not oids:
        return {}
    users = await User.find({"_id": {"$in": oids}}).to_list()
    return {
        str(u.id): (getattr(u, "full_name", None) or getattr(u, "name", None) or u.email or str(u.id))
        for u in users
    }


@router.get("/", response_model=List[TransactionResponse])
async def list_my_transactions(current_user: User = Depends(get_current_user)):
    """List transactions belonging to the current user (or all for admin)."""
    uid = str(current_user.id)
    if current_user.role == "admin":
        txs = await Transaction.find_all().sort("-created_at").to_list()
    elif current_user.role == "farmer":
        txs = await Transaction.find(Transaction.farmer_id == uid).sort("-created_at").to_list()
    else:
        txs = await Transaction.find(Transaction.buyer_id == uid).sort("-created_at").to_list()
    return [serialize_transaction(t) for t in txs]


@router.get("/report")
async def download_transaction_report(
    format: str = Query("pdf", pattern="^(pdf|csv)$"),
    status: Optional[str] = Query(None),
    crop_name: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    """Generate and download a filtered PDF or CSV transaction report."""
    uid = str(current_user.id)
    query: dict = {}
    if current_user.role == "farmer":
        query["farmer_id"] = uid
    elif current_user.role != "admin":
        query["buyer_id"] = uid

    if status and status.strip().lower() != "all":
        query["status"] = status.strip().lower()
    if crop_name and crop_name.strip():
        query["crop_name"] = {"$regex": re.escape(crop_name.strip()), "$options": "i"}

    start_dt = _parse_iso_date(date_from, end_of_day=False)
    end_dt = _parse_iso_date(date_to, end_of_day=True)
    if start_dt or end_dt:
        date_filter: dict = {}
        if start_dt:
            date_filter["$gte"] = start_dt
        if end_dt:
            date_filter["$lte"] = end_dt
        query["created_at"] = date_filter

    txs = await Transaction.find(query).sort("-created_at").to_list()
    party_names = await _resolve_party_names(txs)

    if format == "csv":
        content = generate_transaction_report_csv(txs, party_names)
        return Response(
            content=content,
            media_type="text/csv",
            headers={
                "Content-Disposition": 'attachment; filename="agriconnect-transactions-report.csv"'
            },
        )

    pdf_bytes = generate_transaction_report_pdf(
        transactions=txs,
        user=current_user,
        party_names=party_names,
        status_filter=status if status and status.lower() != "all" else None,
        crop_filter=crop_name,
        date_from=date_from,
        date_to=date_to,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="agriconnect-transactions-report.pdf"'
        },
    )


@router.get("/{transaction_id}/invoice")
async def download_transaction_invoice(
    transaction_id: str,
    current_user: User = Depends(get_current_user),
):
    """Generate and download a PDF invoice / digital receipt for a transaction."""
    try:
        tx = await Transaction.get(PydanticObjectId(transaction_id))
    except Exception:
        tx = None

    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found.")

    uid = str(current_user.id)
    if current_user.role != "admin" and tx.farmer_id != uid and tx.buyer_id != uid:
        raise HTTPException(status_code=403, detail="Unauthorized.")

    farmer = None
    buyer = None
    try:
        farmer = await User.get(PydanticObjectId(tx.farmer_id))
    except Exception:
        pass
    try:
        buyer = await User.get(PydanticObjectId(tx.buyer_id))
    except Exception:
        pass

    pdf_bytes = generate_transaction_invoice_pdf(tx=tx, farmer=farmer, buyer=buyer)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="invoice-{transaction_id}.pdf"'
        },
    )


@router.get("/{transaction_id}", response_model=TransactionResponse)
async def get_transaction(
    transaction_id: str,
    current_user: User = Depends(get_current_user),
):
    """Get a single transaction receipt (authorized parties or admin only)."""
    try:
        tx = await Transaction.get(PydanticObjectId(transaction_id))
    except Exception:
        tx = None

    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found.")

    uid = str(current_user.id)
    if current_user.role != "admin" and tx.farmer_id != uid and tx.buyer_id != uid:
        raise HTTPException(status_code=403, detail="Unauthorized.")

    return serialize_transaction(tx)


@router.post("/{transaction_id}/cancel")
async def cancel_transaction_and_refund(
    transaction_id: str,
    current_user: User = Depends(get_current_user),
):
    """Cancel an eligible transaction and automatically refund paid funds to the buyer's wallet."""
    from pymongo import ReturnDocument
    from app.models.wallet import Wallet, WalletTransaction
    from app.api.routes.payment import _get_or_create_wallet
    from app.services.notification_service import create_and_send_notification
    from app.core.websocket_manager import manager

    try:
        tx_oid = PydanticObjectId(transaction_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid transaction ID.")

    tx = await Transaction.get(tx_oid)
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found.")

    uid = str(current_user.id)
    if current_user.role != "admin" and tx.farmer_id != uid and tx.buyer_id != uid:
        raise HTTPException(status_code=403, detail="Unauthorized.")

    if tx.status == "cancelled":
        raise HTTPException(status_code=400, detail="Transaction is already cancelled.")
    if tx.status not in ("pending", "payment_initiated", "completed"):
        raise HTTPException(status_code=409, detail=f"Cannot cancel transaction in status '{tx.status}'.")

    was_paid = tx.status == "completed"
    now = datetime.now(timezone.utc)
    tx.status = "cancelled"
    await tx.save()

    refunded_amount = 0.0
    new_wallet_balance = None
    if was_paid:
        wallet = await _get_or_create_wallet(tx.buyer_id)
        updated_wallet = await Wallet.get_motor_collection().find_one_and_update(
            {"_id": wallet.id},
            {"$inc": {"balance": tx.amount}, "$set": {"updated_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        new_wallet_balance = round(updated_wallet["balance"], 2)
        refunded_amount = tx.amount

        wtx = WalletTransaction(
            wallet_id=str(wallet.id),
            user_id=tx.buyer_id,
            type="credit",
            amount=tx.amount,
            description=f"Refund for cancelled {tx.crop_name} (Tx #{str(tx.id)[-6:]})",
            reference_id=str(tx.id),
            balance_after=new_wallet_balance,
            status="completed",
            created_at=now,
        )
        await wtx.insert()

        await manager.send_to_user(
            tx.buyer_id,
            {"type": "wallet_updated", "balance": new_wallet_balance},
        )
        await create_and_send_notification(
            user_id=tx.buyer_id,
            title="Transaction Refunded to Wallet",
            message=f"₹{tx.amount:,.2f} for {tx.crop_name} has been refunded to your prepaid wallet.",
            notif_type="wallet",
            reference_id=str(tx.id),
        )

    await create_and_send_notification(
        user_id=tx.farmer_id,
        title="Transaction Cancelled",
        message=f"Transaction for {tx.crop_name} (₹{tx.amount:,.2f}) was cancelled.",
        notif_type="transaction",
        reference_id=str(tx.id),
    )

    return {
        "success": True,
        "transaction_id": str(tx.id),
        "status": "cancelled",
        "refunded": was_paid,
        "refunded_amount": refunded_amount,
        "new_wallet_balance": new_wallet_balance,
    }

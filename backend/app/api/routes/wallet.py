"""
AgriConnect AI - Buyer Prepaid Wallet Routes
Balance lookup, transaction history, and atomic wallet settlement for accepted bids.
Top-ups go through Razorpay Test Mode (/api/payment/create-order & /api/payment/verify).
"""

from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from beanie import PydanticObjectId
from pymongo import ReturnDocument

from app.core.security import get_current_buyer
from app.core.websocket_manager import manager
from app.models.user import User
from app.models.wallet import Wallet, WalletTransaction
from app.models.transaction import Transaction
from app.schemas.payment import WalletResponse, WalletTransactionResponse
from app.api.routes.payment import _get_or_create_wallet, _finalize_transaction_completion
from app.services.notification_service import create_and_send_notification

LOW_WALLET_BALANCE_THRESHOLD = 500.0

router = APIRouter()


@router.get("/balance", response_model=WalletResponse)
async def get_wallet_balance(current_buyer: User = Depends(get_current_buyer)):
    """Return the buyer's current prepaid wallet balance."""
    wallet = await _get_or_create_wallet(str(current_buyer.id))
    return WalletResponse(
        id=str(wallet.id),
        user_id=wallet.user_id,
        balance=round(wallet.balance, 2),
        currency=wallet.currency,
        is_active=wallet.is_active,
        updated_at=wallet.updated_at,
    )


@router.get("/history", response_model=List[WalletTransactionResponse])
async def get_wallet_history(current_buyer: User = Depends(get_current_buyer)):
    """Return the buyer's wallet credit/debit history."""
    records = (
        await WalletTransaction.find(WalletTransaction.user_id == str(current_buyer.id))
        .sort("-created_at")
        .to_list()
    )
    return [
        WalletTransactionResponse(
            id=str(r.id),
            wallet_id=r.wallet_id,
            user_id=r.user_id,
            type=r.type,
            amount=r.amount,
            description=r.description,
            reference_id=r.reference_id,
            balance_after=r.balance_after,
            status=r.status,
            created_at=r.created_at,
        )
        for r in records
    ]


@router.post("/pay-transaction/{transaction_id}")
async def pay_transaction_with_wallet(
    transaction_id: str,
    current_buyer: User = Depends(get_current_buyer),
):
    """
    Pay for an accepted bid transaction using the buyer's prepaid wallet balance.
    Uses atomic conditional updates on both Transaction and Wallet to prevent
    duplicate deductions and overdrafts.
    """
    try:
        tx_oid = PydanticObjectId(transaction_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid transaction ID.")

    now = datetime.now(timezone.utc)
    motor_tx = Transaction.get_motor_collection()

    # Step 1: Lock transaction atomically
    locked_tx = await motor_tx.find_one_and_update(
        {
            "_id": tx_oid,
            "buyer_id": str(current_buyer.id),
            "status": {"$in": ["pending", "payment_initiated"]},
        },
        {"$set": {"status": "processing_wallet"}},
        return_document=ReturnDocument.AFTER,
    )
    if not locked_tx:
        raise HTTPException(
            status_code=409,
            detail="Transaction not found, unauthorized, or already paid/processing.",
        )

    amount = locked_tx["amount"]
    wallet = await _get_or_create_wallet(str(current_buyer.id))
    motor_wallet = Wallet.get_motor_collection()

    # Step 2: Atomically deduct only if balance >= amount
    updated_wallet = await motor_wallet.find_one_and_update(
        {"_id": wallet.id, "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount}, "$set": {"updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    if not updated_wallet:
        # Rollback lock
        await motor_tx.update_one({"_id": tx_oid}, {"$set": {"status": "pending"}})
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient wallet balance (available: ₹{wallet.balance:,.2f}, required: ₹{amount:,.2f}). Please add funds via Razorpay.",
        )

    new_balance = round(updated_wallet["balance"], 2)

    # Step 3: Record wallet debit and complete transaction
    wtx = WalletTransaction(
        wallet_id=str(wallet.id),
        user_id=str(current_buyer.id),
        type="debit",
        amount=amount,
        description=f"Payment for {locked_tx['crop_name']} (Tx #{str(tx_oid)[-6:]})",
        reference_id=str(tx_oid),
        balance_after=new_balance,
        status="completed",
        created_at=now,
    )
    await wtx.insert()

    await motor_tx.update_one(
        {"_id": tx_oid},
        {
            "$set": {
                "status": "completed",
                "payment_method": "prepaid_wallet",
                "completed_at": now,
            }
        },
    )

    tx = await Transaction.get(tx_oid)
    points = await _finalize_transaction_completion(tx, "Prepaid Wallet")

    await manager.send_to_user(
        str(current_buyer.id),
        {"type": "wallet_updated", "balance": new_balance},
    )

    low_balance_warning = new_balance < LOW_WALLET_BALANCE_THRESHOLD
    if low_balance_warning:
        await create_and_send_notification(
            user_id=str(current_buyer.id),
            title="Low Wallet Balance",
            message=f"Your prepaid wallet balance is low (₹{new_balance:,.2f}). Add funds to continue instant bidding settlements.",
            notif_type="wallet",
            reference_id=str(wallet.id),
        )

    return {
        "success": True,
        "message": "Transaction paid successfully via prepaid wallet.",
        "transaction_id": str(tx.id),
        "new_wallet_balance": new_balance,
        "reward_points_earned": points,
        "low_balance_warning": low_balance_warning,
    }

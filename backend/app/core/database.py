"""
AgriConnect AI - MongoDB Database Connection
Uses Motor (async MongoDB driver) with Beanie ODM.
"""

from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie
from app.core.config import settings

# Global database client reference
db_client: AsyncIOMotorClient = None


async def connect_to_mongodb():
    """Initialize MongoDB connection and Beanie ODM."""
    global db_client

    db_client = AsyncIOMotorClient(settings.MONGODB_URL)
    database = db_client[settings.MONGODB_DB_NAME]

    # Import all document models here
    from app.models.user import User
    from app.models.product import Product
    from app.models.bid import Bid
    from app.models.transaction import Transaction
    from app.models.wallet import Wallet, WalletTransaction
    from app.models.reward import RewardPoints, RewardHistory
    from app.models.reward_rule import RewardRule
    from app.models.report import Report
    from app.models.equipment import Equipment
    from app.models.equipment_order import EquipmentOrder
    from app.models.chat import ChatMessage
    from app.models.notification import Notification
    from app.models.market_price import MarketPrice
    from app.models.ai_conversation import AIConversation

    await init_beanie(
        database=database,
        document_models=[
            User,
            Product,
            Bid,
            Transaction,
            Wallet,
            WalletTransaction,
            RewardPoints,
            RewardHistory,
            RewardRule,
            Report,
            Equipment,
            EquipmentOrder,
            ChatMessage,
            Notification,
            MarketPrice,
            AIConversation,
        ],
    )

    print(f"✅ Connected to MongoDB: {settings.MONGODB_DB_NAME}")


async def close_mongodb_connection():
    """Close MongoDB connection."""
    global db_client
    if db_client:
        db_client.close()
        print("❌ MongoDB connection closed.")


def get_database():
    """Get the database instance."""
    if db_client is None:
        return None
    return db_client[settings.MONGODB_DB_NAME]


async def ping_mongodb() -> dict:
    """Ping MongoDB to verify live connectivity and list collections."""
    if db_client is None:
        return {"connected": False, "collections": []}
    try:
        await db_client.admin.command("ping")
        db = db_client[settings.MONGODB_DB_NAME]
        collections = await db.list_collection_names()
        return {"connected": True, "collections": sorted(collections)}
    except Exception:
        return {"connected": False, "collections": []}

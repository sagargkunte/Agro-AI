"""
AgriConnect AI - Main FastAPI Application
Entry point for the backend server.
"""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

from app.core.config import settings
from app.core.database import connect_to_mongodb, close_mongodb_connection, ping_mongodb
from app.middleware.error_handler import register_exception_handlers
from app.schemas.common import HealthResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan: startup and shutdown events."""
    # Startup
    await connect_to_mongodb()
    
    # Ensure upload directories exist
    for subdir in ["crops", "equipment", "profiles"]:
        os.makedirs(os.path.join(settings.UPLOAD_DIR, subdir), exist_ok=True)
    
    print(f"🚀 {settings.APP_NAME} backend started on port {settings.BACKEND_PORT}")
    yield
    # Shutdown
    await close_mongodb_connection()


app = FastAPI(
    title=settings.APP_NAME,
    description="Intelligent Farmer-to-Market Direct Trading and Real-Time Bidding Platform",
    version="1.0.0",
    lifespan=lifespan,
)

# Register global exception handlers
register_exception_handlers(app)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files
# StaticFiles validates its directory when the app is imported, before the
# lifespan startup hook runs. Create it here so a fresh checkout can start.
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")


# ----- Import and register API routes -----
from app.api.routes import auth, users, products, bids, transactions, wallet, rewards
from app.api.routes import equipment, chat, notifications, market, ai_assistant, admin, payment, voice
from app.api.websockets import ws_routes

# Auth & Users
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(users.router, prefix="/api/users", tags=["Users"])

# Marketplace
app.include_router(products.router, prefix="/api/products", tags=["Products"])
app.include_router(bids.router, prefix="/api/bids", tags=["Bids"])
app.include_router(transactions.router, prefix="/api/transactions", tags=["Transactions"])

# Payment & Wallet
app.include_router(payment.router, prefix="/api/payment", tags=["Payment"])
app.include_router(wallet.router, prefix="/api/wallet", tags=["Wallet"])

# Rewards
app.include_router(rewards.router, prefix="/api/rewards", tags=["Rewards"])

# Equipment
app.include_router(equipment.router, prefix="/api/equipment", tags=["Equipment"])

# Communication
app.include_router(chat.router, prefix="/api/chat", tags=["Chat"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["Notifications"])

# Market Intelligence
app.include_router(market.router, prefix="/api/market", tags=["Market Intelligence"])

# AI Assistant & Voice
app.include_router(ai_assistant.router, prefix="/api/ai", tags=["AI Assistant"])
app.include_router(voice.router, prefix="/api/voice", tags=["ElevenLabs Voice"])

# Admin
app.include_router(admin.router, prefix="/api/admin", tags=["Admin"])

# WebSocket routes
app.include_router(ws_routes.router)


@app.get("/", tags=["Health"])
async def root():
    return {
        "app": settings.APP_NAME,
        "status": "running",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/health", response_model=HealthResponse, tags=["Health"])
async def health_check():
    db_status = await ping_mongodb()
    return HealthResponse(
        status="healthy" if db_status["connected"] else "degraded",
        app=settings.APP_NAME,
        database=settings.MONGODB_DB_NAME,
        mongodb_connected=db_status["connected"],
        collections=db_status["collections"],
    )

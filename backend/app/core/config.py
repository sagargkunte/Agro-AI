"""
AgriConnect AI - Application Settings
Loads configuration from environment variables using pydantic-settings.
"""

from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings
from pydantic import Field, field_validator


class Settings(BaseSettings):
    """Application configuration loaded from .env file."""

    @field_validator("DEBUG", mode="before")
    @classmethod
    def normalize_debug_setting(cls, value):
        # Some launch environments export DEBUG=warn as a log-level value.
        # This setting controls a boolean, so treat log-level strings as off.
        if isinstance(value, str) and value.strip().lower() in {
            "warn", "warning", "info", "error", "critical", "debug"
        }:
            return value.strip().lower() == "debug"
        return value

    # ----- Application -----
    APP_NAME: str = "AgriConnect AI"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "change-this-secret-key-in-production"
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    FRONTEND_URL: str = "http://localhost:5173"

    # ----- MongoDB -----
    MONGODB_URL: str = "mongodb://localhost:27017"
    MONGODB_DB_NAME: str = "agriconnect_ai"

    # ----- JWT -----
    JWT_SECRET_KEY: str = "change-this-jwt-secret-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # ----- OpenRouter -----
    OPENROUTER_API_KEY: str = ""
    OPENROUTER_MODEL: str = "meta-llama/llama-3.1-8b-instruct"

    # ----- ElevenLabs -----
    ELEVENLABS_API_KEY: str = ""
    ELEVENLABS_VOICE_ID: str = ""
    ELEVENLABS_MODEL_ID: str = "eleven_multilingual_v2"
    ELEVENLABS_STT_MODEL_ID: str = "scribe_v2"
    ELEVENLABS_AGENT_ID: str = ""

    # ----- Deepgram Voice (active voice-chat pipeline) -----
    DEEPGRAM_API_KEY: str = ""
    DEEPGRAM_STT_MODEL: str = "nova-3"
    DEEPGRAM_TTS_EN_VOICE: str = "flux-meena-en"
    DEEPGRAM_TTS_KN_VOICE: str = "flux-manjunath-kn"

    # ----- External multilingual voice chatbot -----
    VOICE_CHAT_API_URL: str = "https://able-napkin-book.ngrok-free.dev/chat"

    # ----- Market Data (data.gov.in / Agmarknet) -----
    DATA_GOV_API_KEY: str = ""

    # ----- Razorpay -----
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""

    # ----- File Uploads -----
    UPLOAD_DIR: str = "uploads"
    MAX_FILE_SIZE_MB: int = 10
    ALLOWED_IMAGE_TYPES: str = "image/jpeg,image/png,image/webp"

    # ----- CORS -----
    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:3000"

    # ----- Rate Limiting -----
    RATE_LIMIT_PER_MINUTE: int = 60

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",")]

    @property
    def allowed_image_types_list(self) -> List[str]:
        return [t.strip() for t in self.ALLOWED_IMAGE_TYPES.split(",")]

    @property
    def max_file_size_bytes(self) -> int:
        return self.MAX_FILE_SIZE_MB * 1024 * 1024

    class Config:
        # Resolve relative to the backend directory so the key loads whether
        # Uvicorn is started from the repo root or from backend/.
        env_file = str(Path(__file__).resolve().parents[2] / ".env")
        env_file_encoding = "utf-8"
        case_sensitive = True


# Singleton settings instance
settings = Settings()

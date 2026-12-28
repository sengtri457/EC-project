import os
from datetime import timedelta


def build_config() -> dict:
    cors_raw = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    cors_origins = [origin.strip() for origin in cors_raw.split(",") if origin.strip()]
    is_production = os.getenv("FLASK_ENV") == "production"
    default_demo = "false" if is_production else "true"

    return {
        "SECRET_KEY": os.getenv("SECRET_KEY", "dev-secret-change-me"),
        "SQLALCHEMY_DATABASE_URI": os.getenv(
            "DATABASE_URL",
            "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/clothes_shop",
        ),
        "SQLALCHEMY_TRACK_MODIFICATIONS": False,
        "SQLALCHEMY_ENGINE_OPTIONS": {"pool_pre_ping": True},
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SAMESITE": "Lax",
        "SESSION_COOKIE_SECURE": is_production,
        "PERMANENT_SESSION_LIFETIME": timedelta(hours=12),
        "CORS_ORIGINS": cors_origins,
        "BAKONG_ACCOUNT_ID": os.getenv("BAKONG_ACCOUNT_ID", "clothes_shop@aclb"),
        "BAKONG_MERCHANT_NAME": os.getenv("BAKONG_MERCHANT_NAME", "Clothes Shop"),
        "BAKONG_MERCHANT_CITY": os.getenv("BAKONG_MERCHANT_CITY", "Phnom Penh"),
        "BAKONG_API_BASE_URL": os.getenv("BAKONG_API_BASE_URL", "https://api-bakong.nbc.gov.kh"),
        "BAKONG_API_TOKEN": os.getenv("BAKONG_API_TOKEN", ""),
        "KHQR_ALLOW_DEMO_CONFIRM": os.getenv(
            "KHQR_ALLOW_DEMO_CONFIRM", default_demo
        ).lower()
        == "true",
        "ALLOW_DEMO_CARD_PAYMENT": os.getenv(
            "ALLOW_DEMO_CARD_PAYMENT", default_demo
        ).lower()
        == "true",
        "KHQR_EXPIRY_MINUTES": int(os.getenv("KHQR_EXPIRY_MINUTES", "30")),
    }

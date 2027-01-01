import os
from datetime import timedelta
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from sqlalchemy.pool import NullPool

DEFAULT_DATABASE_URL = (
    "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/clothes_shop"
)


def normalize_database_url(raw_url: str | None) -> str:
    cleaned = (raw_url or "").strip()
    if not cleaned:
        return DEFAULT_DATABASE_URL

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+psycopg://" + cleaned[len("postgres://") :]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+psycopg://" + cleaned[len("postgresql://") :]

    parsed = urlsplit(cleaned)
    if "pgbouncer" in parsed.query.lower():
        filtered = [
            (key, value)
            for key, value in parse_qsl(parsed.query, keep_blank_values=True)
            if key.lower() != "pgbouncer"
        ]
        cleaned = urlunsplit(
            (parsed.scheme, parsed.netloc, parsed.path, urlencode(filtered), parsed.fragment)
        )

    return cleaned


def build_engine_options(database_uri: str, is_serverless: bool = False) -> dict:
    if database_uri.startswith("sqlite"):
        return {}

    uses_supabase_pooler = ("pooler.supabase.com" in database_uri) or (
        ":6543" in database_uri
    )
    connect_args: dict = {}
    if is_serverless or uses_supabase_pooler:
        # Supavisor transaction pooling (port 6543) does not support prepared statements.
        connect_args["prepare_threshold"] = None
    if "supabase.com" in database_uri and "sslmode=" not in database_uri.lower():
        connect_args["sslmode"] = "require"

    options: dict = (
        {"poolclass": NullPool} if is_serverless else {"pool_pre_ping": True}
    )
    if connect_args:
        options["connect_args"] = connect_args
    return options


def _first_non_empty_env(*names: str, default: str = "") -> str:
    for name in names:
        raw = os.getenv(name)
        if raw is not None and raw.strip():
            return raw.strip()
    return default


def build_config() -> dict:
    cors_raw = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    cors_origins = [origin.strip() for origin in cors_raw.split(",") if origin.strip()]
    is_production = os.getenv("FLASK_ENV") == "production"
    default_demo = "false" if is_production else "true"
    database_uri = normalize_database_url(os.getenv("DATABASE_URL"))
    is_serverless = bool(os.getenv("VERCEL"))
    telegram_chat_ids = [
        chat_id.strip()
        for chat_id in _first_non_empty_env(
            "TELEGRAM_ADMIN_CHAT_IDS", "TELEGRAM_ADMIN_CHAT_ID"
        ).split(",")
        if chat_id.strip()
    ]

    return {
        "SECRET_KEY": os.getenv("SECRET_KEY", "dev-secret-change-me"),
        "SQLALCHEMY_DATABASE_URI": database_uri,
        "SQLALCHEMY_TRACK_MODIFICATIONS": False,
        "SQLALCHEMY_ENGINE_OPTIONS": build_engine_options(
            database_uri, is_serverless=is_serverless
        ),
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SAMESITE": "Lax",
        "SESSION_COOKIE_SECURE": is_production,
        "PERMANENT_SESSION_LIFETIME": timedelta(hours=12),
        "CORS_ORIGINS": cors_origins,
        "BAKONG_ACCOUNT_ID": _first_non_empty_env(
            "BAKONG_ACCOUNT_ID", default="clothes_shop@aclb"
        ),
        "BAKONG_MERCHANT_NAME": _first_non_empty_env(
            "BAKONG_MERCHANT_NAME", default="ClothesDev"
        ),
        "BAKONG_MERCHANT_CITY": _first_non_empty_env(
            "BAKONG_MERCHANT_CITY", default="Phnom Penh"
        ),
        "BAKONG_API_BASE_URL": _first_non_empty_env(
            "BAKONG_API_BASE_URL",
            "BAKONG_API_URL",
            default="https://api-bakong.nbc.gov.kh",
        ),
        "BAKONG_API_TOKEN": _first_non_empty_env(
            "BAKONG_API_TOKEN",
            "BAKONG_ACCESS_TOKEN",
            default="",
        ),
        "KHQR_ALLOW_DEMO_CONFIRM": os.getenv(
            "KHQR_ALLOW_DEMO_CONFIRM", default_demo
        ).lower()
        == "true",
        "ALLOW_DEMO_CARD_PAYMENT": os.getenv(
            "ALLOW_DEMO_CARD_PAYMENT", default_demo
        ).lower()
        == "true",
        "KHQR_EXPIRY_MINUTES": int(os.getenv("KHQR_EXPIRY_MINUTES", "30")),
        "APP_PUBLIC_URL": _first_non_empty_env("APP_PUBLIC_URL").rstrip("/"),
        "TELEGRAM_BOT_TOKEN": _first_non_empty_env("TELEGRAM_BOT_TOKEN"),
        "TELEGRAM_ADMIN_CHAT_IDS": telegram_chat_ids,
        "SUPABASE_URL": _first_non_empty_env("SUPABASE_URL").rstrip("/"),
        "SUPABASE_PUBLISHABLE_KEY": _first_non_empty_env(
            "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"
        ),
        "SUPABASE_SECRET_KEY": _first_non_empty_env(
            "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"
        ),
        "SUPABASE_ADMIN_ALERTS_TOPIC": _first_non_empty_env(
            "SUPABASE_ADMIN_ALERTS_TOPIC"
        ),
    }

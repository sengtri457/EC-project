from sqlalchemy.exc import OperationalError
from sqlalchemy.pool import NullPool
from werkzeug.middleware.proxy_fix import ProxyFix
from app import create_app
from app.config import (
    DEFAULT_DATABASE_URL,
    build_engine_options,
    normalize_database_url,
)
from app.extensions import db


def test_root_endpoint_returns_service_metadata(client):
    res = client.get("/")
    assert res.status_code == 200
    assert res.is_json
    assert res.get_json() == {
        "service": "ClothesDev API",
        "status": "ok",
        "health": "/api/health",
    }


def test_health_endpoint_returns_ok(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.is_json
    assert res.get_json() == {"status": "ok", "database": "connected"}


def test_health_endpoint_returns_503_when_database_fails(client, monkeypatch):
    def broken_execute(*args, **kwargs):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(db.session, "execute", broken_execute)
    res = client.get("/api/health")
    assert res.status_code == 503
    assert res.get_json() == {"status": "error", "database": "disconnected"}


def test_normalize_database_url_variants():
    assert (
        normalize_database_url("postgres://user:pw@host:6543/postgres")
        == "postgresql+psycopg://user:pw@host:6543/postgres"
    )
    assert (
        normalize_database_url(
            "postgresql://user:pw@host:6543/postgres?pgbouncer=true&sslmode=require"
        )
        == "postgresql+psycopg://user:pw@host:6543/postgres?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pw@host:5432/db")
        == "postgresql+psycopg://user:pw@host:5432/db"
    )
    assert normalize_database_url("sqlite:///:memory:") == "sqlite:///:memory:"
    assert normalize_database_url("") == DEFAULT_DATABASE_URL
    assert normalize_database_url(None) == DEFAULT_DATABASE_URL


def test_build_engine_options_for_sqlite_local_and_supabase():
    assert build_engine_options("sqlite:///:memory:", is_serverless=True) == {}
    assert build_engine_options(DEFAULT_DATABASE_URL, is_serverless=False) == {
        "pool_pre_ping": True
    }
    assert build_engine_options(
        "postgresql+psycopg://u:p@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres",
        is_serverless=True,
    ) == {
        "poolclass": NullPool,
        "connect_args": {"prepare_threshold": None, "sslmode": "require"},
    }
    assert build_engine_options(
        "postgresql+psycopg://u:p@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres",
        is_serverless=False,
    ) == {
        "pool_pre_ping": True,
        "connect_args": {"prepare_threshold": None, "sslmode": "require"},
    }
    assert build_engine_options(
        "postgresql+psycopg://u:p@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=disable",
        is_serverless=True,
    ) == {
        "poolclass": NullPool,
        "connect_args": {"prepare_threshold": None},
    }


def test_create_app_enables_proxy_fix_and_clears_pg_options_on_vercel(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    vercel_app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        }
    )
    assert isinstance(vercel_app.wsgi_app, ProxyFix)
    assert vercel_app.config["SQLALCHEMY_ENGINE_OPTIONS"] == {}

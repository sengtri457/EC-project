from sqlalchemy.exc import OperationalError
from app.extensions import db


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

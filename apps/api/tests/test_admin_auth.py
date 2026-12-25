from app.extensions import db
from app.models import AdminUser
from app.seed import seed_database


def _seed(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")
    seed_database()


def test_admin_me_and_logout_require_authentication(app, client, monkeypatch):
    _seed(monkeypatch)

    me_resp = client.get("/api/admin/me")
    assert me_resp.status_code == 401
    assert me_resp.get_json() == {"error": "Authentication required"}

    logout_resp = client.post("/api/admin/logout")
    assert logout_resp.status_code == 401
    assert logout_resp.get_json() == {"error": "Authentication required"}


def test_admin_login_rejects_missing_and_invalid_credentials(app, client, monkeypatch):
    _seed(monkeypatch)

    missing_resp = client.post("/api/admin/login", json={})
    assert missing_resp.status_code == 400

    wrong_pw = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "wrong-password"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.get_json() == {"error": "Invalid email or password"}
    assert client.get("/api/admin/me").status_code == 401

    unknown_email = client.post(
        "/api/admin/login",
        json={"email": "nobody@clothes-shop.com", "password": "AdminPass123!"},
    )
    assert unknown_email.status_code == 401
    assert unknown_email.get_json() == {"error": "Invalid email or password"}


def test_admin_login_me_and_logout_lifecycle_sets_httponly_cookie(
    app, client, monkeypatch
):
    _seed(monkeypatch)

    login_resp = client.post(
        "/api/admin/login",
        json={"email": "  ADMIN@CLOTHES-SHOP.COM ", "password": "AdminPass123!"},
    )
    assert login_resp.status_code == 200
    admin = login_resp.get_json()["admin"]
    assert admin["email"] == "admin@clothes-shop.com"
    assert admin["name"] == "Clothes Shop Admin"
    assert "id" in admin

    set_cookie = login_resp.headers.get("Set-Cookie", "")
    assert "HttpOnly" in set_cookie
    assert "SameSite=Lax" in set_cookie

    me_resp = client.get("/api/admin/me")
    assert me_resp.status_code == 200
    assert me_resp.get_json() == {"admin": admin}

    logout_resp = client.post("/api/admin/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.get_json() == {"ok": True}

    assert client.get("/api/admin/me").status_code == 401


def test_admin_required_rejects_deleted_admin_session(app, client, monkeypatch):
    _seed(monkeypatch)

    login_resp = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "AdminPass123!"},
    )
    assert login_resp.status_code == 200
    assert client.get("/api/admin/me").status_code == 200

    admin = db.session.query(AdminUser).filter_by(email="admin@clothes-shop.com").one()
    db.session.delete(admin)
    db.session.commit()

    stale_me = client.get("/api/admin/me")
    assert stale_me.status_code == 401
    assert stale_me.get_json() == {"error": "Authentication required"}

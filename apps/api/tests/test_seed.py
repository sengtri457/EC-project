from app.extensions import db
from app.models import AdminUser, Capsule, Category, Product, ProductSize
from app.seed import seed_database


def test_seed_database_populates_normalized_tables_and_is_idempotent(app, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "SeedTestPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")

    first = seed_database()
    assert first == {
        "admins": 1,
        "categories": 12,
        "capsules": 4,
        "products": 26,
        "product_sizes": 107,
    }

    assert db.session.query(AdminUser).count() == 1
    assert db.session.query(Category).count() == 12
    assert db.session.query(Capsule).count() == 4
    assert db.session.query(Product).count() == 26
    assert db.session.query(ProductSize).count() == 107

    products = db.session.query(Product).all()
    assert all(p.status == "active" for p in products)
    assert max(p.id for p in products) == 45
    assert all(
        sum(row.stock for row in p.size_rows) == p.stock
        for p in products
        if p.size_rows
    )

    jacket = db.session.get(Product, 1).to_dict()
    assert jacket["slug"] == "raw-denim-jacket"
    assert jacket["department"] == "clothes"
    assert jacket["subcategory"] == "sweater"
    assert jacket["capsuleId"] == "core"
    assert jacket["sizes"] == ["S", "M", "L", "XL"]

    runners = db.session.get(Product, 11).to_dict()
    assert runners["slug"] == "nitro-track-runners"
    assert runners["department"] == "shoes"
    assert runners["subcategory"] == "running"
    assert runners["capsuleId"] is None
    assert runners["sizes"] == ["8", "9", "10", "11", "12"]

    admin = db.session.query(AdminUser).filter_by(email="admin@clothes-shop.com").one()
    assert admin.check_password("SeedTestPass123!") is True

    second = seed_database()
    assert second == {
        "admins": 0,
        "categories": 0,
        "capsules": 0,
        "products": 0,
        "product_sizes": 0,
    }
    assert db.session.query(AdminUser).count() == 1
    assert db.session.query(Category).count() == 12
    assert db.session.query(Capsule).count() == 4
    assert db.session.query(Product).count() == 26
    assert db.session.query(ProductSize).count() == 107


def test_seed_cli_command_runs_idempotently(app, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "cli-admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "CliSecretPass456!")
    monkeypatch.setenv("ADMIN_NAME", "CLI Admin")

    runner = app.test_cli_runner()
    first = runner.invoke(args=["seed"])
    assert first.exit_code == 0
    assert "1 admin(s)" in first.output
    assert "12 categor" in first.output
    assert "4 capsule(s)" in first.output
    assert "26 product(s)" in first.output
    assert "107 size(s)" in first.output
    assert "CliSecretPass456!" not in first.output

    second = runner.invoke(args=["seed"])
    assert second.exit_code == 0
    assert "0 admin(s)" in second.output
    assert "0 categor" in second.output
    assert "0 capsule(s)" in second.output
    assert "0 product(s)" in second.output
    assert "0 size(s)" in second.output
    assert "CliSecretPass456!" not in second.output

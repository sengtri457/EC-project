from decimal import Decimal
from app.extensions import db
from app.models import Category, Product
from app.seed import seed_database


def _seed(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "TestPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Admin")
    seed_database()


def _create_product(**overrides) -> Product:
    defaults = {
        "title": "Hidden Archive Coat",
        "slug": "hidden-archive-coat",
        "description": "Not publicly listed.",
        "price": Decimal("299.00"),
        "stock": 4,
        "image_url": "/collection/hidden.webp",
        "status": "inactive",
        "audience": "men",
        "fabric": "Wool",
    }
    defaults.update(overrides)
    product = Product(**defaults)
    db.session.add(product)
    db.session.commit()
    return product


def test_list_products_returns_only_active_products(app, client, monkeypatch):
    _seed(monkeypatch)
    hidden = _create_product()

    response = client.get("/api/products")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["total"] == 26
    assert len(payload["products"]) == 26
    ids = [item["id"] for item in payload["products"]]
    assert ids == sorted(ids)
    assert hidden.id not in ids
    assert all(item["status"] == "active" for item in payload["products"])


def test_list_products_filters_and_sorts(app, client, monkeypatch):
    _seed(monkeypatch)
    sweater_cat = db.session.query(Category).filter_by(slug="sweater").one()
    unisex_denim = _create_product(
        title="Unisex Studio Denim Pullover",
        slug="unisex-studio-denim-pullover",
        description="Everyday washed denim knit.",
        price=Decimal("120.00"),
        status="active",
        audience="unisex",
        category_id=sweater_cat.id,
        fabric="Organic Cotton Denim",
    )

    resp_asc = client.get("/api/products?q=denim&audience=men&sort=price-asc")
    assert resp_asc.status_code == 200
    items_asc = resp_asc.get_json()["products"]
    assert len(items_asc) > 0
    assert unisex_denim.id in [item["id"] for item in items_asc]
    assert all(item["audience"] in ("men", "unisex") for item in items_asc)
    prices_asc = [item["price"] for item in items_asc]
    assert prices_asc == sorted(prices_asc)

    resp_desc = client.get("/api/products?q=denim&sort=price-desc")
    assert resp_desc.status_code == 200
    prices_desc = [item["price"] for item in resp_desc.get_json()["products"]]
    assert len(prices_desc) > 0
    assert prices_desc == sorted(prices_desc, reverse=True)

    resp_running = client.get("/api/products?dept=shoes&subcategory=running")
    assert resp_running.status_code == 200
    running_items = resp_running.get_json()["products"]
    assert [item["id"] for item in running_items] == [11]

    resp_hoodies = client.get("/api/products?department=clothes&subcategory=hoodies")
    assert resp_hoodies.status_code == 200
    hoodie_items = resp_hoodies.get_json()["products"]
    assert len(hoodie_items) == 5
    assert all(
        item["department"] == "clothes" and item["subcategory"] == "hoodies"
        for item in hoodie_items
    )

    resp_core = client.get("/api/products?capsule=core")
    assert resp_core.status_code == 200
    assert [item["id"] for item in resp_core.get_json()["products"]] == [1, 2, 3, 4]

    resp_parent_search = client.get("/api/products?q=shoes")
    assert resp_parent_search.status_code == 200
    assert [item["id"] for item in resp_parent_search.get_json()["products"]] == [11]


def test_get_product_detail_active_inactive_and_missing(app, client, monkeypatch):
    _seed(monkeypatch)
    hidden = _create_product()

    active_resp = client.get("/api/products/1")
    assert active_resp.status_code == 200
    product = active_resp.get_json()["product"]
    assert product["id"] == 1
    assert product["slug"] == "raw-denim-jacket"
    assert product["department"] == "clothes"
    assert product["subcategory"] == "sweater"
    assert product["capsuleId"] == "core"
    assert product["sizes"] == ["S", "M", "L", "XL"]

    inactive_resp = client.get(f"/api/products/{hidden.id}")
    assert inactive_resp.status_code == 404
    assert inactive_resp.get_json() == {"error": "Product not found"}

    missing_resp = client.get("/api/products/999999")
    assert missing_resp.status_code == 404
    assert missing_resp.get_json() == {"error": "Product not found"}


def test_list_capsules_returns_curated_capsules_with_only_active_products(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    first_product = db.session.get(Product, 1)
    first_product.status = "inactive"
    db.session.commit()

    response = client.get("/api/capsules")
    assert response.status_code == 200
    groups = response.get_json()["capsules"]
    assert len(groups) == 4
    assert [group["capsule"]["slug"] for group in groups] == [
        "core",
        "outerwear",
        "knitwear",
        "denim",
    ]
    assert [group["capsule"]["id"] for group in groups] == [
        "core",
        "outerwear",
        "knitwear",
        "denim",
    ]

    for group in groups:
        meta = group["capsule"]
        for key in ("id", "dbId", "slug", "name", "subtitle", "badge", "sortOrder", "productIds"):
            assert key in meta
        assert all(item["status"] == "active" for item in group["products"])

    core_group = groups[0]
    assert core_group["capsule"]["productIds"] == [2, 3, 4]
    assert [item["id"] for item in core_group["products"]] == [2, 3, 4]
    assert [len(group["products"]) for group in groups] == [3, 4, 4, 4]


def test_validate_cart_returns_live_prices_and_stock_issues(app, client, monkeypatch):
    _seed(monkeypatch)
    product = db.session.get(Product, 1)
    product.status = "inactive"
    db.session.commit()
    p3_price = float(db.session.get(Product, 3).price)
    p4_price = float(db.session.get(Product, 4).price)

    bad = client.post("/api/cart/validate", json={"items": "not-a-list"})
    assert bad.status_code == 400

    resp = client.post(
        "/api/cart/validate",
        json={
            "items": [
                {"productId": 1, "quantity": 1, "size": "M"},
                {"productId": 3, "quantity": 999, "size": "M"},
                {"productId": 3, "quantity": 1, "size": "XXXL"},
                {"productId": 999999, "quantity": 1},
                {"productId": 4, "quantity": 1, "size": "M"},
            ]
        },
    )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["hasIssues"] is True
    results = body["items"]
    assert len(results) == 5

    assert results[0]["productId"] == 1
    assert results[0]["available"] is False
    assert results[0]["reason"] == "inactive"

    assert results[1]["productId"] == 3
    assert results[1]["available"] is False
    assert results[1]["reason"] == "insufficient_stock"
    assert results[1]["livePrice"] == p3_price

    assert results[2]["productId"] == 3
    assert results[2]["available"] is False
    assert results[2]["reason"] == "invalid_size"

    assert results[3]["productId"] == 999999
    assert results[3]["available"] is False
    assert results[3]["reason"] == "missing"

    assert results[4]["productId"] == 4
    assert results[4]["available"] is True
    assert results[4]["reason"] is None
    assert results[4]["availableStock"] > 0
    assert results[4]["livePrice"] == p4_price


def test_validate_cart_aggregates_cross_size_stock_against_product_stock(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    product = db.session.get(Product, 3)
    product.stock = 5
    for row in product.size_rows:
        if row.size_label in ("S", "M"):
            row.stock = 4
    db.session.commit()

    over = client.post(
        "/api/cart/validate",
        json={
            "items": [
                {"productId": 3, "quantity": 3, "size": "S"},
                {"productId": 3, "quantity": 3, "size": "M"},
            ]
        },
    )
    assert over.status_code == 200
    over_body = over.get_json()
    assert over_body["hasIssues"] is True
    for item in over_body["items"]:
        assert item["available"] is False
        assert item["reason"] == "insufficient_stock"
        assert item["availableStock"] == 2

    exact = client.post(
        "/api/cart/validate",
        json={
            "items": [
                {"productId": 3, "quantity": 2, "size": "S"},
                {"productId": 3, "quantity": 3, "size": "M"},
            ]
        },
    )
    assert exact.status_code == 200
    exact_body = exact.get_json()
    assert exact_body["hasIssues"] is False
    assert exact_body["items"][0]["available"] is True
    assert exact_body["items"][0]["availableStock"] == 2
    assert exact_body["items"][1]["available"] is True
    assert exact_body["items"][1]["availableStock"] == 3


def test_validate_cart_aggregates_duplicate_lines_case_insensitively(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    product = db.session.get(Product, 3)
    product.stock = 10
    for row in product.size_rows:
        if row.size_label == "M":
            row.stock = 3
    one_size = _create_product(
        title="One Size Studio Scarf",
        slug="one-size-studio-scarf",
        price=Decimal("45.00"),
        stock=3,
        status="active",
    )
    db.session.commit()

    sized_resp = client.post(
        "/api/cart/validate",
        json={
            "items": [
                {"productId": 3, "quantity": 2, "size": "m"},
                {"productId": 3, "quantity": 2, "size": "M"},
            ]
        },
    )
    assert sized_resp.status_code == 200
    sized_body = sized_resp.get_json()
    assert sized_body["hasIssues"] is True
    for item in sized_body["items"]:
        assert item["available"] is False
        assert item["reason"] == "insufficient_stock"
        assert item["size"] == "M"
        assert item["availableStock"] == 3

    one_size_resp = client.post(
        "/api/cart/validate",
        json={
            "items": [
                {"productId": one_size.id, "quantity": 2},
                {"productId": one_size.id, "quantity": 2},
            ]
        },
    )
    assert one_size_resp.status_code == 200
    one_size_body = one_size_resp.get_json()
    assert one_size_body["hasIssues"] is True
    for item in one_size_body["items"]:
        assert item["available"] is False
        assert item["reason"] == "insufficient_stock"
        assert item["availableStock"] == 3


def test_list_products_supports_optional_pagination(app, client, monkeypatch):
    _seed(monkeypatch)
    resp = client.get("/api/products?page=2&per_page=10")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["total"] == 26
    assert body["page"] == 2
    assert body["perPage"] == 10
    assert body["pages"] == 3
    assert len(body["products"]) == 10

    page3 = client.get("/api/products?page=3&per_page=10")
    assert page3.status_code == 200
    assert len(page3.get_json()["products"]) == 6

    clamped = client.get("/api/products?page=1&per_page=500")
    assert clamped.status_code == 200
    assert clamped.get_json()["perPage"] == 100

    bad = client.get("/api/products?page=abc")
    assert bad.status_code == 400

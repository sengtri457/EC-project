from app.seed import seed_database


def _seed_and_login(client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")
    seed_database()
    resp = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "AdminPass123!"},
    )
    assert resp.status_code == 200


def test_admin_products_endpoints_require_auth(app, client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")
    seed_database()

    assert client.get("/api/admin/products").status_code == 401
    assert client.get("/api/admin/taxonomies").status_code == 401
    assert client.post("/api/admin/products", json={}).status_code == 401
    assert client.get("/api/admin/products/1").status_code == 401
    assert client.put("/api/admin/products/1", json={}).status_code == 401
    assert client.delete("/api/admin/products/1").status_code == 401


def test_admin_create_list_get_and_validation(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    assert client.post("/api/admin/products", json={"description": "x", "price": 10, "stock": 1, "image_url": "/a.webp"}).status_code == 400
    assert client.post("/api/admin/products", json={"name": "Item", "description": "", "price": 10, "stock": 1, "image_url": "/a.webp"}).status_code == 400
    assert client.post("/api/admin/products", json={"name": "Item", "description": "desc", "price": -5, "stock": 1, "image_url": "/a.webp"}).status_code == 400
    assert client.post("/api/admin/products", json={"name": "Item", "description": "desc", "price": 10, "stock": -1, "image_url": "/a.webp"}).status_code == 400
    assert client.post("/api/admin/products", json={"name": "Item", "description": "desc", "price": 10, "stock": 1, "image_url": "/a.webp", "status": "archived"}).status_code == 400
    assert client.post("/api/admin/products", json={"name": "Item", "description": "desc", "price": 10, "stock": 1, "image_url": "javascript:alert(1)"}).status_code == 400

    first_resp = client.post(
        "/api/admin/products",
        json={
            "name": "Boxy Studio Hoodie",
            "description": "Heavyweight brushed cotton hoodie.",
            "price": 145.5,
            "stock": 12,
            "image_url": "https://example.com/hoodie.webp",
            "status": "active",
            "subcategory": "hoodies",
            "capsuleId": "core",
            "sizes": ["S", "M", "L"],
        },
    )
    assert first_resp.status_code == 201
    first = first_resp.get_json()["product"]
    assert first["title"] == "Boxy Studio Hoodie"
    assert first["slug"] == "boxy-studio-hoodie"
    assert first["price"] == 145.5
    assert first["stock"] == 12
    assert first["department"] == "clothes"
    assert first["subcategory"] == "hoodies"
    assert first["capsuleId"] == "core"
    assert first["sizes"] == ["S", "M", "L"]

    dup_resp = client.post(
        "/api/admin/products",
        json={
            "name": "Boxy Studio Hoodie",
            "description": "Second edition inactive hoodie.",
            "price": 150,
            "stock": 0,
            "image_url": "/collection/hoodie-2.webp",
            "status": "inactive",
        },
    )
    assert dup_resp.status_code == 201
    second = dup_resp.get_json()["product"]
    assert second["slug"] == "boxy-studio-hoodie-2"
    assert second["status"] == "inactive"

    list_resp = client.get("/api/admin/products")
    assert list_resp.status_code == 200
    list_body = list_resp.get_json()
    assert list_body["total"] == 28
    ids = [item["id"] for item in list_body["products"]]
    assert first["id"] in ids
    assert second["id"] in ids

    assert client.get(f"/api/admin/products/{second['id']}").status_code == 200
    assert client.get("/api/admin/products/999999").status_code == 404


def test_admin_update_product_toggles_visibility_and_replaces_sizes(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)

    created = client.post(
        "/api/admin/products",
        json={
            "title": "Merino Rib Sweater",
            "description": "Soft merino wool knit.",
            "price": 160,
            "stock": 8,
            "thumbnail": "/collection/sweater.webp",
            "status": "active",
            "sizes": ["S", "M"],
        },
    )
    assert created.status_code == 201
    pid = created.get_json()["product"]["id"]
    assert client.get(f"/api/products/{pid}").status_code == 200

    updated = client.put(
        f"/api/admin/products/{pid}",
        json={
            "title": "Merino Rib Sweater V2",
            "price": 175.25,
            "stock": 5,
            "status": "inactive",
            "sizes": ["M", "L", "XL"],
        },
    )
    assert updated.status_code == 200
    product = updated.get_json()["product"]
    assert product["title"] == "Merino Rib Sweater V2"
    assert product["price"] == 175.25
    assert product["stock"] == 5
    assert product["status"] == "inactive"
    assert product["sizes"] == ["M", "L", "XL"]

    assert client.get(f"/api/products/{pid}").status_code == 404
    public_ids = [item["id"] for item in client.get("/api/products").get_json()["products"]]
    assert pid not in public_ids

    admin_get = client.get(f"/api/admin/products/{pid}")
    assert admin_get.status_code == 200
    assert admin_get.get_json()["product"]["status"] == "inactive"


def test_admin_delete_product_preserves_order_item_history(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    order_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Dara Sok",
                "email": "dara@example.com",
                "phone": "012999888",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Boeng Keng Kang (BKK)",
                "streetAddress": "St 51",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "cod",
            },
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert order_resp.status_code == 201
    order_code = order_resp.get_json()["order"]["id"]

    delete_resp = client.delete("/api/admin/products/1")
    assert delete_resp.status_code == 200
    assert delete_resp.get_json() == {"deleted": True, "id": 1}

    assert client.get("/api/admin/products/1").status_code == 404
    assert client.delete("/api/admin/products/1").status_code == 404

    order_lookup = client.get(f"/api/orders/{order_code}")
    assert order_lookup.status_code == 200
    item = order_lookup.get_json()["order"]["items"][0]
    assert item["title"] == "Raw Denim Jacket"
    assert item["price"] == 220.0
    assert item["productId"] == 0


def test_admin_product_size_stock_distribution_and_explicit_update(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)

    created = client.post(
        "/api/admin/products",
        json={
            "name": "Boxy Cotton Tee",
            "description": "Heavyweight jersey tee.",
            "price": 32,
            "stock": 12,
            "image_url": "/collection/boxy-tee.webp",
            "status": "active",
            "sizes": ["S", "M", "L"],
        },
    )
    assert created.status_code == 201
    product = created.get_json()["product"]
    assert product["sizeStock"] == {"S": 4, "M": 4, "L": 4}
    assert product["stock"] == 12

    updated = client.put(
        f"/api/admin/products/{product['id']}",
        json={
            "sizes": ["S", "M", "L"],
            "sizeStock": {"S": 2, "M": 5, "L": 3},
        },
    )
    assert updated.status_code == 200
    u_prod = updated.get_json()["product"]
    assert u_prod["sizeStock"] == {"S": 2, "M": 5, "L": 3}
    assert u_prod["stock"] == 10

    redistributed = client.put(
        f"/api/admin/products/{product['id']}",
        json={"stock": 7},
    )
    assert redistributed.status_code == 200
    r_prod = redistributed.get_json()["product"]
    assert r_prod["stock"] == 7
    assert sum(r_prod["sizeStock"].values()) == 7
    assert r_prod["sizeStock"] == {"S": 3, "M": 2, "L": 2}


def test_admin_taxonomies_and_clearing_optional_fields(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    tax = client.get("/api/admin/taxonomies")
    assert tax.status_code == 200
    tax_body = tax.get_json()
    assert len(tax_body["categories"]) >= 12
    assert len(tax_body["capsules"]) >= 4
    for cat in tax_body["categories"]:
        for key in ("id", "parentId", "parentSlug", "name", "slug"):
            assert key in cat

    paged = client.get("/api/admin/products?page=2&per_page=10")
    assert paged.status_code == 200
    paged_body = paged.get_json()
    assert paged_body["total"] == 26
    assert paged_body["page"] == 2
    assert paged_body["perPage"] == 10
    assert paged_body["pages"] == 3
    assert len(paged_body["products"]) == 10

    upd = client.put(
        "/api/admin/products/1",
        json={"categoryId": None, "capsuleId": None, "fabric": None},
    )
    assert upd.status_code == 200
    product = upd.get_json()["product"]
    assert product["categoryId"] is None
    assert product["capsuleId"] is None
    assert product["fabric"] is None

    bad_sub = client.put(
        "/api/admin/products/1",
        json={"subcategory": "nonexistent-slug"},
    )
    assert bad_sub.status_code == 400

    bad_dept = client.put(
        "/api/admin/products/1",
        json={"department": "nonexistent-dept"},
    )
    assert bad_dept.status_code == 400


def test_admin_product_rejects_invalid_price_sizes_and_audience(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    valid = {
        "name": "Item",
        "description": "desc",
        "price": 10,
        "stock": 4,
        "image_url": "/a.webp",
    }
    invalid_fields = (
        {"price": 0},
        {"price": "0.004"},
        {"price": "NaN"},
        {"price": 100000000},
        {"sizes": ["M", "m"]},
        {"audience": "robots"},
    )
    for override in invalid_fields:
        created = client.post("/api/admin/products", json={**valid, **override})
        updated = client.put("/api/admin/products/1", json=override)
        assert created.status_code == 400, override
        assert updated.status_code == 400, override

    highest = client.post("/api/admin/products", json={**valid, "price": "99999999.99"})
    assert highest.status_code == 201


def test_admin_products_list_summary_covers_all_pages(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    everything = client.get("/api/admin/products").get_json()
    first_page = client.get("/api/admin/products?page=1&per_page=2").get_json()
    assert len(first_page["products"]) == 2
    assert first_page["summary"] == everything["summary"]
    assert first_page["summary"]["active"] + first_page["summary"]["inactive"] == everything["total"]

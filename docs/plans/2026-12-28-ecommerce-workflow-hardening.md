# Clothes™ Shop E-Commerce Workflow and Technical Hardening Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Harden the Clothes™ Shop e-commerce workflow end-to-end across customer experience, payment security, inventory integrity, apparel size variants, guest order tracking, SSR filtering, and automated frontend/backend testing.

**Architecture:** All backend invariants live in Flask (`apps/api/app/services/*`) backed by PostgreSQL 3NF tables and Alembic migrations chained from current head `8aa02a0aec35`. Public storefront pages (`apps/web/app/*`) remain dynamic SSR via `API_INTERNAL_URL`, client mutations go through same-origin `/api/*` rewrites, and cart/variant state is validated authoritatively by Flask before persisting orders or accepting payments.

**Tech Stack:** Next.js 16.5.3 (App Router), React 19.3.0, TypeScript 5, Tailwind CSS v4, Vitest, Flask 3.1+, SQLAlchemy 2.0+, Flask-Migrate (Alembic), `psycopg[binary]` v3, `bakong-khqr` 0.7+, PostgreSQL 16/18, `pytest`.

---

## Pre-Implementation Notes & Scope Summary

1. **Git Workflow (`CONTRIBUTING.md`):**
   - `development` is the only authorized base branch. Never touch `main`.
   - Execute one PR per phase (or per task) from a feature branch created off `development`, targeting `development`.
   - Use Conventional Commits (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`) with scopes (`api`, `web`, `db`, `khqr`, `admin`, `planning`, `repo`). No AI-tool attribution in commits or PR descriptions.
2. **Windows Tooling Notes:**
   - Do not use `&&` or `||` in Windows PowerShell 5.1; use `;` and check `$LASTEXITCODE`.
   - Invoke the Flask venv directly: `apps\api\.venv\Scripts\pytest.exe`, `apps\api\.venv\Scripts\flask.exe`, or `py` launcher (never bare `python`).
   - Run TypeScript checks with `apps\web\node_modules\.bin\tsc.cmd --noEmit`.
3. **Database & Migration Baseline:**
   - Current Alembic head revision: `8aa02a0aec35` (`apps/api/migrations/versions/8aa02a0aec35_normalize_schema_to_3nf_categories_.py`).
   - Baseline verified on `development` (`e651335`): `pytest` 39/39 passing (SQLite in-memory default via `apps/api/tests/conftest.py`), `tsc --noEmit` passing.
   - Run `TEST_DATABASE_URL=postgresql+psycopg://...` during CI/verification to exercise PostgreSQL `SELECT ... FOR UPDATE` row locking and sequence sync.
4. **Anti-Slop & Engineering Standards (`ANTISLOP.md`):**
   - Keep `apps/api/app/services/pricing.py` and `apps/web/lib/pricing.ts` synchronized as the single source of truth; Flask is authoritative on writes.
   - Delete dead legacy code (`apps/web/data/products.ts`, `apps/web/lib/orders.ts`) rather than leaving stale mocks behind.
   - Every UI control must perform real behavior; every data-driven route must provide explicit loading, empty, and error states.
   - Never use em dashes or spaced double hyphens in prose or UI copy.

## Phase Overview

| Phase | Focus | Tasks | Suggested Branch |
| :--- | :--- | :--- | :--- |
| **Phase 1** | P0 commerce safety, payment security, and inventory integrity | Tasks 1 to 4 | `fix/p0-order-payment-security` |
| **Phase 2** | Apparel variant and per-size selection workflow | Tasks 5 to 6 | `feat/product-size-variants` |
| **Phase 3** | Customer experience, conversion trust, and UX flow resilience | Tasks 7 to 9 | `fix/ux-flow-and-order-tracking` |
| **Phase 4** | True SSR filtering, pagination, admin UX polish, and test parity | Tasks 10 to 11 | `refactor/ssr-catalog-and-tests` |

---

## Phase 1: P0 Commerce Safety, Payment Security and Inventory Integrity

### Task 1: Enforce Order Status State Machine, Atomic Stock Restock on Cancel, and Payment Sync

**Files:**
- Modify: `apps/api/app/services/orders.py`
- Modify: `apps/api/app/routes/admin_orders.py:55-82`
- Modify: `apps/api/app/routes/orders.py:42-106`
- Test: `apps/api/tests/test_admin_orders_api.py`, `apps/api/tests/test_orders_api.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_admin_orders_api.py`:
```python
from app.extensions import db
from app.models import Product


def test_admin_order_status_state_machine_restocks_and_syncs_payment(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    khqr_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Dara Kim",
                "email": "dara@example.com",
                "phone": "012222333",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Daun Penh",
                "streetAddress": "House #10, St 19",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 2}],
        },
    )
    assert khqr_resp.status_code == 201
    order_code = khqr_resp.get_json()["order"]["id"]
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock - 2

    # Transition pending_payment -> cancelled restores stock once.
    cancel_resp = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "cancelled"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.get_json()["order"]["status"] == "cancelled"
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock

    # Idempotent repeat cancel must not double-restock.
    repeat_cancel = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "cancelled"},
    )
    assert repeat_cancel.status_code == 409
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock

    # Invalid transition from terminal cancelled state must fail.
    invalid_resp = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "delivered"},
    )
    assert invalid_resp.status_code == 409

    # New KHQR order marked paid by admin syncs payment.status and paidAt.
    paid_order_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Nary Sok",
                "email": "nary@example.com",
                "phone": "098111222",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Tuol Kouk",
                "streetAddress": "House #22, St 315",
                "shippingMethod": "phnom_penh_standard",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1}],
        },
    )
    paid_code = paid_order_resp.get_json()["order"]["id"]
    mark_paid = client.patch(
        f"/api/admin/orders/{paid_code}/status",
        json={"status": "paid"},
    )
    assert mark_paid.status_code == 200
    paid_order = mark_paid.get_json()["order"]
    assert paid_order["status"] == "paid"
    assert paid_order["paymentStatus"] == "paid"
    assert paid_order["paidAt"] is not None

    # Invalid backward transition delivered -> pending_payment rejected.
    client.patch(f"/api/admin/orders/{paid_code}/status", json={"status": "processing"})
    client.patch(f"/api/admin/orders/{paid_code}/status", json={"status": "shipped"})
    client.patch(f"/api/admin/orders/{paid_code}/status", json={"status": "delivered"})
    backwards = client.patch(
        f"/api/admin/orders/{paid_code}/status",
        json={"status": "pending_payment"},
    )
    assert backwards.status_code == 409
```

Add to `apps/api/tests/test_orders_api.py`:
```python
def test_khqr_verify_and_demo_confirm_rejected_for_cancelled_order(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1}]},
    )
    order_code = created.get_json()["order"]["id"]

    order = db.session.query(Order).filter_by(order_code=order_code).one()
    order.status = "cancelled"
    db.session.commit()

    demo_resp = client.post(f"/api/orders/{order_code}/khqr/confirm-demo")
    assert demo_resp.status_code == 409

    verify_resp = client.post(f"/api/orders/{order_code}/khqr/verify")
    assert verify_resp.status_code == 409
```

**Step 2: Run tests to verify they fail**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_admin_orders_api.py::test_admin_order_status_state_machine_restocks_and_syncs_payment apps\api\tests\test_orders_api.py::test_khqr_verify_and_demo_confirm_rejected_for_cancelled_order -v
```
Expected: FAIL because `admin_orders.py` mutates `order.status` directly without state validation, restock, or payment sync, and KHQR routes do not reject cancelled orders.

**Step 3: Write minimal implementation**

In `apps/api/app/services/orders.py`, add the transition map, restock helper, and `update_order_status()`:
```python
VALID_ORDER_STATUSES = (
    "pending_payment",
    "paid",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
)

ALLOWED_ORDER_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "pending_payment": {"paid", "cancelled"},
    "paid": {"processing", "shipped", "cancelled"},
    "processing": {"shipped", "delivered", "cancelled"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}


def restore_order_stock(order: Order) -> None:
    product_ids = sorted({item.product_id for item in order.items if item.product_id})
    if not product_ids:
        return
    query = (
        db.session.query(Product)
        .filter(Product.id.in_(product_ids))
        .order_by(Product.id.asc())
    )
    if db.engine.dialect.name == "postgresql":
        query = query.with_for_update()
    products_by_id = {product.id: product for product in query.all()}
    for item in order.items:
        if item.product_id and item.product_id in products_by_id:
            products_by_id[item.product_id].stock += item.quantity


def update_order_status(order: Order, new_status: str) -> Order:
    clean_status = (new_status or "").strip().lower()
    if clean_status not in VALID_ORDER_STATUSES:
        raise OrderValidationError(
            "Invalid status. Allowed values: " + ", ".join(VALID_ORDER_STATUSES),
            status_code=400,
            field="status",
        )

    allowed = ALLOWED_ORDER_STATUS_TRANSITIONS.get(order.status, set())
    if clean_status not in allowed:
        raise OrderValidationError(
            f"Cannot transition order from '{order.status}' to '{clean_status}'.",
            status_code=409,
            field="status",
        )

    now = datetime.now(timezone.utc)
    payment = order.latest_payment

    if clean_status == "cancelled":
        restore_order_stock(order)
        if payment is not None and payment.status == "pending":
            payment.status = "failed"
    elif clean_status == "paid" and payment is not None and payment.status != "paid":
        payment.status = "paid"
        payment.paid_at = payment.paid_at or now
        payment.external_ref = payment.external_ref or f"ADMIN-{order.order_code}"
    elif (
        clean_status == "delivered"
        and payment is not None
        and payment.method == "cod"
        and payment.status == "pending"
    ):
        payment.status = "paid"
        payment.paid_at = payment.paid_at or now

    order.status = clean_status
    db.session.commit()
    return order
```

Update `apps/api/app/routes/admin_orders.py:55-82`:
```python
from app.services.orders import OrderValidationError, update_order_status


@admin_orders_bp.patch("/orders/<string:order_code>/status")
@admin_required
def update_admin_order_status(order_code: str):
    order = db.session.query(Order).filter_by(order_code=order_code).first()
    if order is None:
        return jsonify({"error": "Order not found"}), 404

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    try:
        updated = update_order_status(order, str(payload.get("status") or ""))
    except OrderValidationError as exc:
        db.session.rollback()
        return jsonify({"error": exc.message}), exc.status_code

    return jsonify({"order": updated.to_dict()}), 200
```

In `apps/api/app/routes/orders.py`, add status guards at the top of both `verify_order_khqr` and `confirm_order_khqr_demo`:
```python
    if order.status == "cancelled" or payment.status == "expired":
        return (
            jsonify({"error": "Order is cancelled or payment has expired."}),
            409,
        )
```

**Step 4: Run tests to verify they pass**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_admin_orders_api.py apps\api\tests\test_orders_api.py -v
```
Expected: PASS (all assertions green).

**Step 5: Commit**

```powershell
git add apps/api/app/services/orders.py apps/api/app/routes/admin_orders.py apps/api/app/routes/orders.py apps/api/tests/test_admin_orders_api.py apps/api/tests/test_orders_api.py
git commit -m "fix(api): enforce order state machine with restock and payment sync"
```

---

### Task 2: Harden Payment Methods, KHQR Expiry TTL, and Receipt Access Tokens

**Files:**
- Modify: `apps/api/app/config.py:5-28`
- Modify: `apps/api/app/models/order.py`
- Modify: `apps/api/app/models/payment.py`
- Create: `apps/api/migrations/versions/<rev>_add_receipt_token_and_payment_expiry.py` (via `flask db migrate`)
- Modify: `apps/api/app/services/orders.py`
- Modify: `apps/api/app/routes/orders.py`
- Modify: `apps/web/types/index.ts`, `apps/web/lib/api.ts`, `apps/web/app/checkout/page.tsx`, `apps/web/app/invoice/[orderId]/page.tsx`
- Test: `apps/api/tests/test_orders_api.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_orders_api.py`:
```python
from datetime import datetime, timedelta, timezone
from app.services.orders import expire_stale_khqr_orders


def test_card_payment_rejected_when_demo_card_disabled(app, client, monkeypatch):
    _seed(monkeypatch)
    app.config["ALLOW_DEMO_CARD_PAYMENT"] = False

    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="card"),
            "items": [{"productId": 1, "quantity": 1}],
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["field"] == "paymentMethod"


def test_get_order_requires_receipt_token_or_admin_session(app, client, monkeypatch):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1}]},
    )
    assert created.status_code == 201
    body = created.get_json()
    order_code = body["order"]["id"]
    receipt_token = body["receiptToken"]
    assert len(receipt_token) >= 24

    assert client.get(f"/api/orders/{order_code}").status_code == 403
    assert client.get(f"/api/orders/{order_code}?token=wrong").status_code == 403

    ok_resp = client.get(f"/api/orders/{order_code}?token={receipt_token}")
    assert ok_resp.status_code == 200
    assert ok_resp.get_json()["order"]["id"] == order_code


def test_expire_stale_khqr_orders_cancels_and_restocks(app, client, monkeypatch):
    _seed(monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 2}]},
    )
    order_code = created.get_json()["order"]["id"]
    order = db.session.query(Order).filter_by(order_code=order_code).one()
    payment = order.latest_payment
    assert payment.expires_at is not None
    payment.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.session.commit()

    expired_count = expire_stale_khqr_orders()
    assert expired_count == 1
    db.session.expire_all()

    refreshed = db.session.query(Order).filter_by(order_code=order_code).one()
    assert refreshed.status == "cancelled"
    assert refreshed.latest_payment.status == "expired"
    assert db.session.get(Product, 1).stock == initial_stock
```

**Step 2: Run tests to verify they fail**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py -k "card_payment_rejected or receipt_token or expire_stale_khqr" -v
```
Expected: FAIL (`ImportError: cannot import name 'expire_stale_khqr_orders'`, missing `receiptToken` and `expires_at`).

**Step 3: Write minimal implementation**

In `apps/api/app/config.py`:
```python
    is_production = os.getenv("FLASK_ENV") == "production"
    default_demo = "false" if is_production else "true"
    # Add inside returned dict:
        "KHQR_ALLOW_DEMO_CONFIRM": os.getenv(
            "KHQR_ALLOW_DEMO_CONFIRM", default_demo
        ).lower() == "true",
        "ALLOW_DEMO_CARD_PAYMENT": os.getenv(
            "ALLOW_DEMO_CARD_PAYMENT", default_demo
        ).lower() == "true",
        "KHQR_EXPIRY_MINUTES": int(os.getenv("KHQR_EXPIRY_MINUTES", "30")),
```

In `apps/api/app/models/order.py`, add `receipt_token` column on `Order` (do not emit it inside public `to_dict()` except explicitly on creation and admin views):
```python
    receipt_token = db.Column(db.String(64), unique=True, nullable=False, index=True)
```

In `apps/api/app/models/payment.py`, add `expires_at` on `Payment` and serialize it in `Payment.to_dict()`:
```python
    expires_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)
```
and inside `Payment.to_dict()`:
```python
            "expiresAt": self.expires_at.isoformat() if self.expires_at else None,
```

Generate migration from `apps/api` (backfilling existing rows with random hex tokens before setting `nullable=False`):
```powershell
Push-Location apps\api
$env:FLASK_APP = "wsgi:app"
.\.venv\Scripts\flask.exe db migrate -m "add receipt_token and payment expires_at"
.\.venv\Scripts\flask.exe db upgrade
Pop-Location
```

In `apps/api/app/services/orders.py`:
- Reject `payment_method == "card"` with `OrderValidationError("Card payment is currently unavailable.", status_code=400, field="paymentMethod")` when `not config.get("ALLOW_DEMO_CARD_PAYMENT", False)`.
- Assign `receipt_token=secrets.token_urlsafe(24)` on `Order(...)`.
- Set `expires_at=now + timedelta(minutes=int(config.get("KHQR_EXPIRY_MINUTES", 30)))` on KHQR `Payment(...)`.
- Return `"receiptToken": order.receipt_token` at the top level of `create_order()` response.
- Add `verify_order_receipt_token(order: Order, provided_token: str | None) -> bool` using `secrets.compare_digest`.
- Add `expire_stale_khqr_orders() -> int`:
```python
def expire_stale_khqr_orders() -> int:
    now = datetime.now(timezone.utc)
    stale_payments = (
        db.session.query(Payment)
        .join(Order, Payment.order_id == Order.id)
        .filter(
            Order.status == "pending_payment",
            Payment.method == "khqr",
            Payment.status == "pending",
            Payment.expires_at.is_not(None),
            Payment.expires_at < now,
        )
        .all()
    )
    count = 0
    for payment in stale_payments:
        order = payment.order
        if order.status != "pending_payment":
            continue
        restore_order_stock(order)
        order.status = "cancelled"
        payment.status = "expired"
        count += 1
    if count:
        db.session.commit()
    return count
```

In `apps/api/app/routes/orders.py`:
- Call `expire_stale_khqr_orders()` before fetching/verifying KHQR orders.
- Require matching `?token=` (or `X-Receipt-Token` header) on `GET /api/orders/<order_code>`, `POST /khqr/verify`, and `POST /khqr/confirm-demo` unless `session.get("admin_id")` is valid; otherwise return `403`.
- Update existing `apps/api/tests/test_orders_api.py` and `apps/api/tests/test_admin_orders_api.py` callers to pass `?token=` when reading public order endpoints.

In `apps/web/types/index.ts`, add `receiptToken?: string` to `CreateOrderResponse` and `expiresAt?: string | null` to `PaymentRecord`.
In `apps/web/lib/api.ts`, add optional `token?: string` parameter to `serverGetOrderByCode`, `getOrderByCode`, `verifyKhqr`, and `confirmDemoKhqr`, forwarding `?token=${encodeURIComponent(token)}`.
In `apps/web/app/checkout/page.tsx` and `apps/web/app/invoice/[orderId]/page.tsx`, preserve `?token=` via `searchParams` when redirecting to and rendering `/invoice/[orderId]`.

**Step 4: Run tests to verify they pass**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests -v
Push-Location apps\web; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: All backend tests PASS and `tsc --noEmit` exits `0`.

**Step 5: Commit**

```powershell
git add apps/api/app/config.py apps/api/app/models/order.py apps/api/app/models/payment.py apps/api/migrations/versions apps/api/app/services/orders.py apps/api/app/routes/orders.py apps/api/tests/test_orders_api.py apps/web/types/index.ts apps/web/lib/api.ts apps/web/app/checkout/page.tsx apps/web/app/invoice/[orderId]/page.tsx
git commit -m "feat(api): add receipt tokens, khqr expiry ttl, and disable fake card in prod"
```

---

### Task 3: Fix Dead Street Address Validation, Customer Upsert Concurrency, and Order-Code Collision Retry

**Files:**
- Modify: `apps/api/app/services/orders.py:22-129`
- Test: `apps/api/tests/test_orders_api.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_orders_api.py`:
```python
def test_order_validation_rejects_empty_street_and_missing_khan(app, client, monkeypatch):
    _seed(monkeypatch)

    empty_street = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(streetAddress="", address=""),
            "items": [{"productId": 1, "quantity": 1}],
        },
    )
    assert empty_street.status_code == 400
    assert empty_street.get_json()["field"] == "streetAddress"

    missing_khan = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(cityProvince="Phnom Penh", khanDistrict=""),
            "items": [{"productId": 1, "quantity": 1}],
        },
    )
    assert missing_khan.status_code == 400
    assert missing_khan.get_json()["field"] == "khanDistrict"


def test_guest_checkout_does_not_overwrite_existing_customer_profile(app, client, monkeypatch):
    _seed(monkeypatch)
    first = client.post(
        "/api/orders",
        json={"customer": _base_customer(name="Sophea Chan", phone="012345678"), "items": [{"productId": 1, "quantity": 1}]},
    )
    assert first.status_code == 201

    second = client.post(
        "/api/orders",
        json={"customer": _base_customer(name="Other Name", phone="099999999"), "items": [{"productId": 3, "quantity": 1}]},
    )
    assert second.status_code == 201

    customer = db.session.query(Customer).filter_by(email="sophea@example.com").one()
    assert customer.full_name == "Sophea Chan"
    assert customer.phone == "012345678"

    orders = db.session.query(Order).order_by(Order.id.asc()).all()
    assert orders[1].recipient_name == "Other Name"
    assert orders[1].recipient_phone == "099999999"
```

**Step 2: Run tests to verify they fail**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py -k "empty_street or overwrite_existing_customer" -v
```
Expected: FAIL because empty `streetAddress` passes validation and the second guest order overwrites `Customer.full_name` and `Customer.phone`.

**Step 3: Write minimal implementation**

In `apps/api/app/services/orders.py`:
- Validate `street_address` length before constructing fallback `raw_address`, enforce Phnom Penh `khan_district`, and bound phone digits to `8..12`:
```python
    if not (8 <= len(phone_digits) <= 12):
        raise OrderValidationError("A valid phone number (8 to 12 digits) is required.", field="phone")

    if len(street_address) < 3:
        raise OrderValidationError(
            "Street and house address must be at least 3 characters.",
            field="streetAddress",
        )

    if city_province == "Phnom Penh" and (not khan_district or len(khan_district) < 2):
        raise OrderValidationError(
            "Please select your Khan / District in Phnom Penh.",
            field="khanDistrict",
        )
```
- Update `_upsert_customer()` to use a nested savepoint (`with db.session.begin_nested():`) catching `IntegrityError` on concurrent insert and preserving existing customer profile fields for unauthenticated guest checkouts.
- Update `_generate_order_code()` with a 5-attempt collision check against `Order.order_code`:
```python
def _generate_unique_order_code() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    for _ in range(5):
        candidate = f"ORD-{stamp}-{secrets.token_hex(4).upper()}"
        exists = db.session.query(Order.id).filter_by(order_code=candidate).first()
        if exists is None:
            return candidate
    raise OrderValidationError("Could not allocate order reference.", status_code=500)
```

**Step 4: Run tests to verify they pass**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py -v
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/services/orders.py apps/api/tests/test_orders_api.py
git commit -m "fix(api): enforce street and khan validation and safe customer upsert"
```

---

### Task 4: KHQR Network Resilience and Admin Auth Hardening

**Files:**
- Modify: `apps/api/app/services/khqr.py:113-148`
- Modify: `apps/api/app/__init__.py`
- Modify: `apps/api/app/routes/admin_auth.py`
- Test: `apps/api/tests/test_khqr_service.py`, `apps/api/tests/test_admin_auth.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_khqr_service.py`:
```python
import requests


def test_check_bakong_payment_catches_network_errors(monkeypatch):
    class FailingKHQR:
        def __init__(self, bakong_token=None, base_url=None, token=None):
            pass

        def check_payment(self, md5_hash):
            raise requests.Timeout("Bakong API timed out")

    monkeypatch.setattr(khqr_service, "KHQR", FailingKHQR)
    result = check_bakong_payment(
        "d" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert result["configured"] is True
    assert result["paid"] is False
    assert result["status"] == "ERROR"
    assert "timed out" in result["error"].lower()
```

Add to `apps/api/tests/test_admin_auth.py`:
```python
import pytest
from app import create_app
from app.routes import admin_auth


def test_create_app_rejects_default_secret_in_production(monkeypatch):
    monkeypatch.setenv("FLASK_ENV", "production")
    monkeypatch.setenv("SECRET_KEY", "dev-secret-change-me")
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        create_app()


def test_admin_login_rate_limits_repeated_failures(app, client, monkeypatch):
    admin_auth._LOGIN_ATTEMPTS.clear()
    _seed(monkeypatch)
    for _ in range(5):
        resp = client.post(
            "/api/admin/login",
            json={"email": "admin@clothes-shop.com", "password": "wrong"},
        )
        assert resp.status_code == 401

    limited = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "wrong"},
    )
    assert limited.status_code == 429
    admin_auth._LOGIN_ATTEMPTS.clear()


def test_admin_mutation_rejects_cross_origin_header(app, client, monkeypatch):
    _seed(monkeypatch)
    login = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "AdminPass123!"},
    )
    assert login.status_code == 200
    bad_origin = client.post(
        "/api/admin/logout",
        headers={"Origin": "https://evil.example"},
    )
    assert bad_origin.status_code == 403
```

**Step 2: Run tests to verify they fail**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_khqr_service.py apps\api\tests\test_admin_auth.py -v
```
Expected: FAIL (`requests.Timeout` propagates unhandled, `create_app` allows default secret, no rate limiter or Origin check).

**Step 3: Write minimal implementation**

In `apps/api/app/services/khqr.py`, import `requests` and catch `(ValueError, requests.RequestException, RuntimeError)` inside `check_bakong_payment`.

In `apps/api/app/__init__.py`, after loading config:
```python
    if os.getenv("FLASK_ENV") == "production" and app.config["SECRET_KEY"] in (
        "",
        "dev-secret-change-me",
        "change-me-in-production-clothes-shop",
    ):
        raise RuntimeError("SECRET_KEY must be set to a strong value in production.")
```

In `apps/api/app/routes/admin_auth.py`:
- Add `_LOGIN_ATTEMPTS: dict[tuple[str, str], list[float]] = {}` sliding window (5 failed attempts per 900 seconds per `(remote_addr, email)`). Clear on successful login. Return `429` when threshold reached.
- Inside `admin_required`, when `request.method in ("POST", "PUT", "PATCH", "DELETE")`, validate `Origin` (or `Referer` origin) when present against `current_app.config["CORS_ORIGINS"]`; reject mismatches with `403`.

**Step 4: Run tests to verify they pass**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_khqr_service.py apps\api\tests\test_admin_auth.py -v
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/services/khqr.py apps/api/app/__init__.py apps/api/app/routes/admin_auth.py apps/api/tests/test_khqr_service.py apps/api/tests/test_admin_auth.py
git commit -m "fix(admin): harden khqr error handling, origin checks, and login rate limit"
```

---

## Phase 2: Apparel Variant and Size Selection Workflow

### Task 5: Per-Size Inventory Schema (`product_sizes.stock`) and Order Line Size Snapshot

**Files:**
- Modify: `apps/api/app/models/product.py:103-133`
- Modify: `apps/api/app/models/order.py:121-163`
- Create: `apps/api/migrations/versions/<rev>_add_size_stock_and_order_item_size.py`
- Modify: `apps/api/app/seed.py:135-146`
- Modify: `apps/api/app/services/orders.py`
- Test: `apps/api/tests/test_models.py`, `apps/api/tests/test_orders_api.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_orders_api.py`:
```python
def test_order_requires_valid_size_and_updates_size_stock(app, client, monkeypatch):
    _seed(monkeypatch)
    missing_size = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1}]},
    )
    assert missing_size.status_code == 400
    assert missing_size.get_json()["field"] == "items"

    product = db.session.get(Product, 1)
    size_row = next(row for row in product.size_rows if row.size_label == "M")
    size_before = size_row.stock
    total_before = product.stock

    ok_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert ok_resp.status_code == 201
    item = ok_resp.get_json()["order"]["items"][0]
    assert item["size"] == "M"

    db.session.expire_all()
    product_after = db.session.get(Product, 1)
    size_after = next(row for row in product_after.size_rows if row.size_label == "M")
    assert size_after.stock == size_before - 1
    assert product_after.stock == total_before - 1
```

**Step 2: Run test to verify it fails**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py::test_order_requires_valid_size_and_updates_size_stock -v
```
Expected: FAIL (`AttributeError: 'ProductSize' object has no attribute 'stock'`).

**Step 3: Write minimal implementation**

- In `ProductSize` (`apps/api/app/models/product.py`), add `stock = db.Column(db.Integer, nullable=False, default=0)` and `db.CheckConstraint("stock >= 0", name="ck_product_sizes_stock_non_negative")`. Expose `"sizeStock": {row.size_label: row.stock for row in self.size_rows}` in `Product.to_dict()`.
- In `OrderItem` (`apps/api/app/models/order.py`), add `size_label = db.Column(db.String(20), nullable=True)` and expose `"size": self.size_label` in `OrderItem.to_dict()`.
- Generate and run Alembic migration (`flask db migrate -m "add size stock and order item size"`).
- In `apps/api/app/seed.py`, distribute `item["stock"]` evenly across `item["sizes"]` so `sum(row.stock) == product.stock`.
- In `apps/api/app/services/orders.py`:
  - Merge cart items by `(product_id, size_label)`.
  - Require a valid `size_label` when `product.size_rows` is non-empty.
  - Lock and decrement matching `ProductSize.stock` alongside `Product.stock`, and restore both inside `restore_order_stock()`.

**Step 4: Run tests to verify they pass**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests -v
```
Expected: PASS (39 existing tests updated for `size` where products have sizes, plus new test passing).

**Step 5: Commit**

```powershell
git add apps/api/app/models/product.py apps/api/app/models/order.py apps/api/migrations/versions apps/api/app/seed.py apps/api/app/services/orders.py apps/api/tests
git commit -m "feat(db): track per-size inventory and order item size snapshot"
```

---

### Task 6: Storefront Size Picker, `(productId, size)` Cart Keying, and Invoice/Admin Display

**Files:**
- Modify: `apps/web/types/index.ts`
- Modify: `apps/web/context/CartContext.tsx`
- Modify: `apps/web/components/AddToCartButton.tsx`
- Modify: `apps/web/components/QuickAddButton.tsx`
- Modify: `apps/web/components/CartDrawer.tsx`
- Modify: `apps/web/components/CartItemRow.tsx`
- Modify: `apps/web/app/checkout/page.tsx`
- Modify: `apps/web/components/InvoiceClient.tsx`
- Modify: `apps/web/lib/invoiceTemplate.ts`
- Modify: `apps/web/app/admin/orders/[id]/page.tsx`
- Create: `apps/web/lib/cartKey.ts`
- Create: `apps/web/lib/__tests__/cartKey.test.ts`

**Step 1: Write the failing test**

Create `apps/web/lib/__tests__/cartKey.test.ts` (run with Vitest installed in Task 11, or install `vitest` now as a devDependency in `apps/web`):
```typescript
import { describe, expect, it } from "vitest";
import { getCartLineKey } from "../cartKey";

describe("getCartLineKey", () => {
  it("separates identical products with different sizes", () => {
    expect(getCartLineKey(1, "M")).not.toBe(getCartLineKey(1, "L"));
    expect(getCartLineKey(1, "M")).toBe("1::M");
  });

  it("normalizes missing size for one-size accessories", () => {
    expect(getCartLineKey(12, undefined)).toBe("12::ONE_SIZE");
    expect(getCartLineKey(12, "")).toBe("12::ONE_SIZE");
  });
});
```

**Step 2: Run test to verify it fails**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run cartKey; Pop-Location
```
Expected: FAIL (`Cannot find module '../cartKey'`).

**Step 3: Write minimal implementation**

Create `apps/web/lib/cartKey.ts`:
```typescript
export function getCartLineKey(productId: number, size?: string | null): string {
  const normalized = (size || "").trim();
  return `${productId}::${normalized || "ONE_SIZE"}`;
}
```

- Update `CartItem` and `CreateOrderPayload["items"]` in `apps/web/types/index.ts` to include `size?: string`, and `Product` to include `sizeStock?: Record<string, number>`.
- Refactor `CartContext.tsx` reducer (`ADD`, `UPDATE_QTY`, `REMOVE`, `TOGGLE_SELECT`, `SET_SELECT`) to match on `getCartLineKey(item.productId, item.size)`.
- Update `AddToCartButton.tsx` to render an accessible `radiogroup` of size buttons showing disabled state when `product.sizeStock?.[size] === 0`; require selection before enabling Add to Bag when `product.sizes.length > 0`.
- Update `QuickAddButton.tsx`: when `product.sizes && product.sizes.length > 1`, render a `<Link href={/products/${product.id}}>` labeled `"Select Size"` instead of blindly adding a sizeless item.
- Display `Size: ${item.size}` in `CartDrawer.tsx`, `CartItemRow.tsx`, `checkout/page.tsx`, `InvoiceClient.tsx`, `invoiceTemplate.ts`, and `admin/orders/[id]/page.tsx`. Pass `size` in `createOrder()` item payloads.

**Step 4: Run tests and typecheck**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run cartKey; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: PASS and `tsc --noEmit` exits `0`.

**Step 5: Commit**

```powershell
git add apps/web
git commit -m "feat(web): add size selector and key cart lines by product and size"
```

---

## Phase 3: Customer Experience, Conversion Trust, and UX Flow Resilience

### Task 7: Resolve Phantom Features, Navigation Reloads, and UI Copy/Token Bugs

**Files:**
- Modify: `apps/web/components/Header.tsx:27-32,139,162-193,446-455,651,1251-1261`
- Modify: `apps/web/components/NewsletterForm.tsx`
- Modify: `apps/web/components/Footer.tsx:79`
- Modify: `apps/web/app/page.tsx:309,508`
- Modify: `apps/web/app/catalog/page.tsx:31-45`
- Modify: `apps/web/components/CatalogClient.tsx:124-141`
- Modify: `apps/web/components/CatalogFilterDrawer.tsx:161`
- Modify: `apps/web/app/products/[id]/page.tsx:96-119,148`
- Modify: `apps/web/app/not-found.tsx`

**Step 1: Write the failing test**

Create `apps/web/lib/__tests__/storefrontConsistency.test.ts`:
```typescript
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

describe("storefront UX hygiene checks", () => {
  it("does not hard-reload via window.location.href in Header", () => {
    expect(readWeb("components/Header.tsx")).not.toContain("window.location.href");
  });

  it("does not render raw &quot; entities inside CatalogFilterDrawer JSX template strings", () => {
    expect(readWeb("components/CatalogFilterDrawer.tsx")).not.toContain("`&quot;");
  });

  it("does not advertise unimplemented WELCOME10 promo code", () => {
    expect(readWeb("components/NewsletterForm.tsx")).not.toContain("WELCOME10");
    expect(readWeb("components/Footer.tsx")).not.toContain("WELCOME10");
  });

  it("links Home Telegram CTA to a valid handle", () => {
    expect(readWeb("app/page.tsx")).not.toContain('href="https://t.me/"');
  });
});
```

**Step 2: Run test to verify it fails**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run storefrontConsistency; Pop-Location
```
Expected: FAIL on all 4 assertions.

**Step 3: Write minimal implementation**

- `Header.tsx`: switch `navigateFilter()` to `useRouter().push(destinationUrl)`; remove dead `EUR`/`GBP` currency dropdown (or wire real `USD/KHR` display context); fix mega-menu *"Double Pleated Raw Denim"* filter from `sweater` to `q: "denim"`; remove misleading `Sale` / `-30%` badges from sort-by-price links.
- `NewsletterForm.tsx` and `Footer.tsx`: remove the unimplemented `WELCOME10` discount code claim (or pair with a real `promo_codes` API endpoint in a follow-up task) and unify support handles to `@clothescambodia` and `concierge@clothesbrand.com`.
- `app/page.tsx`: update Telegram link to `https://t.me/clothescambodia` and SKU label to `CLO-${String(product.id).padStart(4, "0")}`.
- `app/catalog/page.tsx` and `components/CatalogClient.tsx`: keep a single authoritative header block and item count.
- `CatalogFilterDrawer.tsx`: replace `` `&quot;${searchQuery}&quot;` `` with `` `"${searchQuery}"` ``.
- `app/products/[id]/page.tsx`: turn audience, department, and subcategory breadcrumb spans into clickable `<Link href="/catalog?...">` links and standardize SKU to `CLO-`.
- `app/not-found.tsx`: apply `Clothes™` editorial tokens (`border-border bg-paper text-ink`) and link *"Return to Catalog"* to `/catalog`.

**Step 4: Run tests and typecheck**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run storefrontConsistency; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/web/components/Header.tsx apps/web/components/NewsletterForm.tsx apps/web/components/Footer.tsx apps/web/app/page.tsx apps/web/app/catalog/page.tsx apps/web/components/CatalogClient.tsx apps/web/components/CatalogFilterDrawer.tsx apps/web/app/products/[id]/page.tsx apps/web/app/not-found.tsx apps/web/lib/__tests__/storefrontConsistency.test.ts
git commit -m "fix(web): remove dead controls, fix nav reloads, and align copy and tokens"
```

---

### Task 8: SSR Loading Skeletons, Error Boundaries, Live Cart Sync, and KHQR Redirect Flow

**Files:**
- Create: `apps/web/app/loading.tsx`, `apps/web/app/error.tsx`, `apps/web/app/catalog/loading.tsx`, `apps/web/app/products/[id]/loading.tsx`, `apps/web/app/invoice/[orderId]/loading.tsx`
- Modify: `apps/api/app/routes/products.py` (add `POST /api/cart/validate`)
- Modify: `apps/web/lib/api.ts`, `apps/web/app/cart/page.tsx`
- Modify: `apps/web/app/checkout/page.tsx:239-247`
- Modify: `apps/web/lib/invoiceTemplate.ts:35,288,366`
- Test: `apps/api/tests/test_products_api.py`, `apps/web/lib/__tests__/invoiceTemplate.test.ts`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_products_api.py`:
```python
def test_validate_cart_returns_live_prices_and_stock_issues(app, client, monkeypatch):
    _seed(monkeypatch)
    product = db.session.get(Product, 1)
    product.status = "inactive"
    db.session.commit()

    resp = client.post(
        "/api/cart/validate",
        json={
            "items": [
                {"productId": 1, "quantity": 1, "size": "M"},
                {"productId": 3, "quantity": 999, "size": "M"},
            ]
        },
    )
    assert resp.status_code == 200
    results = {r["productId"]: r for r in resp.get_json()["items"]}
    assert results[1]["available"] is False
    assert results[1]["reason"] == "inactive"
    assert results[3]["available"] is False
    assert results[3]["reason"] == "insufficient_stock"
```

Create `apps/web/lib/__tests__/invoiceTemplate.test.ts`:
```typescript
import { describe, expect, it } from "vitest";
import { buildInvoiceHtml } from "../invoiceTemplate";
import type { Order } from "@/types";

const baseOrder: Order = {
  id: "ORD-20261228-AAA111",
  createdAt: "2026-12-28T10:00:00Z",
  status: "pending_payment",
  paymentStatus: "pending",
  subtotal: 40,
  shippingCost: 0,
  tax: 0,
  total: 40,
  customer: {
    name: "Sophea Chan",
    email: "sophea@example.com",
    phone: "012345678",
    address: "House #42, St 310, Phnom Penh",
    cityProvince: "Phnom Penh",
    streetAddress: "House #42, St 310",
    paymentMethod: "khqr",
    shippingMethod: "phnom_penh_express",
  },
  items: [
    { productId: 3, title: "Thermal Long Sleeve", price: 40, thumbnail: "", quantity: 1 },
  ],
};

describe("buildInvoiceHtml", () => {
  it("reflects pending payment instead of stamping Confirmed Order", () => {
    const html = buildInvoiceHtml(baseOrder);
    expect(html).toContain("Pending Payment");
    expect(html).not.toContain("Confirmed Order");
    expect(html).not.toContain("4242");
  });

  it("shows Amount Paid when order is paid", () => {
    const html = buildInvoiceHtml({
      ...baseOrder,
      status: "paid",
      paymentStatus: "paid",
    });
    expect(html).toContain("Paid");
    expect(html).toContain("Amount Paid");
  });
});
```

**Step 2: Run tests to verify they fail**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_products_api.py::test_validate_cart_returns_live_prices_and_stock_issues -v
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run invoiceTemplate; Pop-Location
```
Expected: FAIL (`404` on `/api/cart/validate`; `buildInvoiceHtml` prints `"Confirmed Order"` and `"Total Due"`).

**Step 3: Write minimal implementation**

- Add `POST /api/cart/validate` in `apps/api/app/routes/products.py` returning live price, active flag, available stock, and reason (`missing`, `inactive`, `invalid_size`, `insufficient_stock`) per line.
- Create skeleton `loading.tsx` files using `animate-pulse bg-surface` blocks and a global `error.tsx` with a Retry button and Home link.
- On `apps/web/app/cart/page.tsx`, call `validateCart()` after `isLoaded` to warn shoppers if price or stock changed before entering checkout.
- On `apps/web/app/checkout/page.tsx`, clear selected cart items immediately after `POST /api/orders` returns `201` and redirect directly to `/invoice/${response.order.id}?token=${encodeURIComponent(response.receiptToken || "")}` so refreshing never loses the KHQR panel or leaves duplicate items in the cart.
- Fix `apps/web/lib/invoiceTemplate.ts` badge (`Paid`, `Pending Payment`, `Cancelled`, `Processing`), totals label (`Amount Paid` vs `Total Due`), and remove hardcoded `•••• 4242`.

**Step 4: Run tests and typecheck**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_products_api.py -v
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run invoiceTemplate; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/routes/products.py apps/api/tests/test_products_api.py apps/web/app apps/web/lib
git commit -m "feat(web): add skeletons, live cart validation, and khqr invoice redirect"
```

---

### Task 9: Guest Order Tracking Lookup (`/orders/track`) and Honest Account UX

**Files:**
- Modify: `apps/api/app/routes/orders.py` (add `POST /api/orders/lookup`)
- Create: `apps/web/app/orders/track/page.tsx`
- Modify: `apps/web/lib/api.ts`, `apps/web/app/login/page.tsx`, `apps/web/components/Footer.tsx`
- Test: `apps/api/tests/test_orders_api.py`

**Step 1: Write the failing test**

Add to `apps/api/tests/test_orders_api.py`:
```python
def test_order_lookup_requires_matching_order_code_and_contact(app, client, monkeypatch):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="track@example.com", phone="012555666"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    order_code = created.get_json()["order"]["id"]

    mismatch = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code, "contact": "wrong@example.com"},
    )
    assert mismatch.status_code == 404

    ok_email = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code, "contact": "TRACK@example.com"},
    )
    assert ok_email.status_code == 200
    assert ok_email.get_json()["order"]["id"] == order_code
    assert ok_email.get_json()["receiptToken"]

    ok_phone = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code, "contact": "012 555 666"},
    )
    assert ok_phone.status_code == 200
```

**Step 2: Run test to verify it fails**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py::test_order_lookup_requires_matching_order_code_and_contact -v
```
Expected: FAIL (`404` because `/api/orders/lookup` does not exist).

**Step 3: Write minimal implementation**

- Add `POST /api/orders/lookup` in `apps/api/app/routes/orders.py` comparing normalized `orderCode` and either lowercased `recipient_email` or digits-only `recipient_phone` via `secrets.compare_digest`. Return `{"order": order.to_dict(), "receiptToken": order.receipt_token}`.
- Add `lookupOrder(orderCode, contact)` to `apps/web/lib/api.ts`.
- Create `apps/web/app/orders/track/page.tsx` with form inputs for Order Reference and Email/Phone, displaying live status progression and a link to `/invoice/[orderId]?token=...`.
- Update `apps/web/app/login/page.tsx` to clearly label local demo profiles and link to `/orders/track` for real order lookup. Add `/orders/track` link in `Footer.tsx`.

**Step 4: Run tests and typecheck**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py -v
Push-Location apps\web; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/routes/orders.py apps/api/tests/test_orders_api.py apps/web/app/orders/track/page.tsx apps/web/lib/api.ts apps/web/app/login/page.tsx apps/web/components/Footer.tsx
git commit -m "feat(web): add db-backed guest order tracking lookup"
```

---

## Phase 4: Scale, Admin UX Polish, and Full-Stack Testing

### Task 10: True SSR Catalog Filtering via `searchParams`, API Pagination, and DB-Driven Admin Forms

**Files:**
- Modify: `apps/api/app/routes/products.py`
- Modify: `apps/api/app/routes/admin_products.py`
- Modify: `apps/api/app/routes/admin_orders.py`
- Modify: `apps/web/app/catalog/page.tsx`, `apps/web/components/CatalogClient.tsx`
- Modify: `apps/web/components/admin/AdminProductForm.tsx`, `apps/web/lib/api.ts`
- Test: `apps/api/tests/test_products_api.py`, `apps/api/tests/test_admin_products_api.py`, `apps/api/tests/test_admin_orders_api.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_products_api.py`:
```python
def test_list_products_supports_optional_pagination(app, client, monkeypatch):
    _seed(monkeypatch)
    resp = client.get("/api/products?page=2&per_page=10")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["total"] == 26
    assert body["page"] == 2
    assert body["perPage"] == 10
    assert len(body["products"]) == 10
```

Add to `apps/api/tests/test_admin_products_api.py`:
```python
def test_admin_taxonomies_and_clearing_optional_fields(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    tax = client.get("/api/admin/taxonomies")
    assert tax.status_code == 200
    assert len(tax.get_json()["categories"]) >= 12
    assert len(tax.get_json()["capsules"]) >= 4

    upd = client.put(
        "/api/admin/products/1",
        json={"categoryId": None, "capsuleId": None, "fabric": None},
    )
    assert upd.status_code == 200
    product = upd.get_json()["product"]
    assert product["categoryId"] is None
    assert product["capsuleId"] is None
    assert product["fabric"] is None

    bad_sub = client.put("/api/admin/products/1", json={"subcategory": "nonexistent-slug"})
    assert bad_sub.status_code == 400
```

**Step 2: Run tests to verify they fail**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_products_api.py::test_list_products_supports_optional_pagination apps\api\tests\test_admin_products_api.py::test_admin_taxonomies_and_clearing_optional_fields -v
```
Expected: FAIL (`page`/`perPage` missing, `/api/admin/taxonomies` returns `404`, unknown `subcategory` ignored).

**Step 3: Write minimal implementation**

- Add optional `page` and `per_page` (clamped `1..100`) pagination metadata (`page`, `perPage`, `pages`, preserving `total`) on `GET /api/products`, `GET /api/admin/products`, and `GET /api/admin/orders`.
- Add `GET /api/admin/taxonomies` in `apps/api/app/routes/admin_products.py`.
- Return `400` in `_resolve_category_id()` when a provided `subcategory` or `department` slug does not exist. Accept explicit `None` to clear `category_id`, `capsule_id`, and `fabric`.
- Update `apps/web/app/catalog/page.tsx` to accept `searchParams: Promise<Record<string, string | string[] | undefined>>` and pass initial filters to `serverGetProducts()`, passing initial filter state into `CatalogClient`.
- Update `AdminProductForm.tsx` to load categories and capsules from `GET /api/admin/taxonomies` as `<select>` dropdowns and send `null` when clearing optional fields.

**Step 4: Run tests and typecheck**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests -v
Push-Location apps\web; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api apps/web/app/catalog/page.tsx apps/web/components/CatalogClient.tsx apps/web/components/admin/AdminProductForm.tsx apps/web/lib/api.ts
git commit -m "feat(api): add pagination, ssr catalog filters, and db-backed admin selects"
```

---

### Task 11: Dead-Code Removal, Frontend Vitest Setup, and PostgreSQL CI Parity

**Files:**
- Delete: `apps/web/data/products.ts`
- Delete: `apps/web/lib/orders.ts`
- Modify: `apps/web/package.json`
- Create: `apps/web/lib/__tests__/pricing.test.ts`
- Create: `apps/web/lib/__tests__/validation.test.ts`
- Modify: `apps/web/next.config.ts` (document or tighten `images.remotePatterns` and `experimental.cpus`)

**Step 1: Write the failing unit tests**

Create `apps/web/lib/__tests__/pricing.test.ts`:
```typescript
import { describe, expect, it } from "vitest";
import { calculateOrderTotals, calculateShipping } from "../pricing";

describe("pricing parity with Flask backend", () => {
  it("matches Phnom Penh express, standard, and provincial tiers", () => {
    expect(calculateShipping(29.99, "phnom_penh_express", "Phnom Penh")).toBe(1.5);
    expect(calculateShipping(30.0, "phnom_penh_express", "Phnom Penh")).toBe(0);
    expect(calculateShipping(29.99, "phnom_penh_standard", "Phnom Penh")).toBe(1.0);
    expect(calculateShipping(120, "provincial", "Phnom Penh")).toBe(2.5);
    expect(calculateShipping(120, "phnom_penh_express", "Siem Reap")).toBe(2.5);
  });

  it("computes tax-included USD and KHR totals", () => {
    expect(calculateOrderTotals(25, "phnom_penh_standard", "Phnom Penh")).toEqual({
      subtotal: 25,
      shippingCost: 1,
      tax: 0,
      total: 26,
      totalKhr: 106600,
    });
  });
});
```

Create `apps/web/lib/__tests__/validation.test.ts`:
```typescript
import { describe, expect, it } from "vitest";
import { validateCustomer } from "../validation";

describe("validateCustomer", () => {
  it("rejects empty street address and missing Phnom Penh khan", () => {
    const res = validateCustomer({
      name: "Sophea Chan",
      email: "sophea@example.com",
      phone: "012345678",
      address: "",
      cityProvince: "Phnom Penh",
      khanDistrict: "",
      streetAddress: "",
      paymentMethod: "khqr",
      shippingMethod: "phnom_penh_express",
    });
    expect(res.isValid).toBe(false);
    expect(res.errors.streetAddress).toBeTruthy();
    expect(res.errors.khanDistrict).toBeTruthy();
  });
});
```

**Step 2: Run tests to verify failure before Vitest script/dependency is added**

Run:
```powershell
Push-Location apps\web; npm run test; Pop-Location
```
Expected: FAIL (`Missing script: "test"`).

**Step 3: Write minimal implementation**

- Install `vitest` as a devDependency in `apps/web` and add `"test": "vitest run"` to `apps/web/package.json`.
- Delete unused legacy files `apps/web/data/products.ts` and `apps/web/lib/orders.ts` after verifying zero imports remain across `apps/web`.
- Run backend tests against PostgreSQL when a local PG instance is available:
  ```powershell
  $env:TEST_DATABASE_URL = "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/clothes_shop_test"
  npm run test:api
  ```

**Step 4: Run full verification suite**

Run:
```powershell
npm run test:api
Push-Location apps\web; npm run test; .\node_modules\.bin\tsc.cmd --noEmit; npm run lint; Pop-Location
npm run build:web
```
Expected: Backend `pytest`, frontend `vitest`, `tsc --noEmit`, `eslint`, and `next build` all exit `0`.

**Step 5: Commit**

```powershell
git add apps/web/package.json apps/web/package-lock.json apps/web/lib/__tests__ apps/web/next.config.ts
git rm apps/web/data/products.ts apps/web/lib/orders.ts
git commit -m "chore(web): remove legacy mock files and add vitest unit suite"
```

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-12-28-ecommerce-workflow-hardening.md`. Two execution options:

1. **Subagent-Driven (this session):** Dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Parallel Session (separate):** Open a new session with `executing-plans`, batch execution with checkpoints.

Recommended sequence: approve and merge this plan PR into `development`, then execute **Phase 1 (Tasks 1 to 4)** first to close the P0 security, payment, and inventory gaps before Phase 2 (size variants) and Phase 3 (UX flow polish).

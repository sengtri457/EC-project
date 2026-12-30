# Admin Telegram Bot & Supabase Realtime Order Alerts Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deliver instant Telegram Bot alerts to store administrators on new orders and confirmed KHQR payments, paired with live, persistent order alerts and auto-refreshing order tables in the `/admin` portal powered by PostgreSQL (`public.admin_alerts`) and Supabase Realtime Broadcast.

**Architecture:** Flask persists each order alert in a 3NF `admin_alerts` table (with a unique `dedupe_key` to prevent duplicate alerts under concurrent KHQR polling), dispatches Telegram Bot HTML messages and non-PII Supabase Realtime REST Broadcast signals synchronously in parallel (bounded by tight HTTP timeouts so Vercel serverless functions never drop background threads and checkout never fails if an external API is slow). Authenticated `/admin` sessions fetch an unguessable server-derived HMAC channel topic from `GET /api/admin/alerts/realtime-config`, subscribe via `@supabase/supabase-js` Broadcast, and re-fetch authoritative alert/order details from Flask over same-origin HttpOnly cookies, with automatic 15-second visibility-aware polling fallback when Supabase Realtime is unconfigured locally.

**Tech Stack:** Flask 3.1+, SQLAlchemy 2.0+, Flask-Migrate (Alembic chained from head `c7b9e41a2d08`), `requests`, PostgreSQL / Supabase Realtime Broadcast REST API, Telegram Bot API (`sendMessage` HTML), Next.js 16.5.3 (App Router), React 19.3.0, TypeScript 5, `@supabase/supabase-js`, Tailwind CSS v4, `pytest`, Vitest.

---

## Pre-Implementation Notes, Security Invariants & Pitfalls

1. **Git Workflow (`CONTRIBUTING.md`):**
   - `development` is the only authorized base branch. Never touch `main`.
   - Create feature branch `feat/admin-realtime-telegram-alerts` from the latest `development`.
   - Note: before switching branches, preserve any existing uncommitted changes (such as `apps/web/AGENTS.md`) without discarding user work.
   - Use Conventional Commits (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`) with scopes (`api`, `web`, `db`, `admin`, `docs`). Zero AI-tool attribution in commit messages or PR descriptions.
   - Open the PR targeting `development`.

2. **Windows PowerShell 5.1 Tooling:**
   - Do not use `&&` or `||`; chain commands with `;` and check `$LASTEXITCODE`.
   - Invoke the Flask venv directly: `apps\api\.venv\Scripts\pytest.exe`, `apps\api\.venv\Scripts\flask.exe`, or `py` launcher (never bare `python`).
   - Run TypeScript checks with `apps\web\node_modules\.bin\tsc.cmd --noEmit`.

3. **Vercel Serverless Execution Pitfall:**
   - Never use fire-and-forget `threading.Thread` daemon workers for Telegram or Supabase Broadcast because Vercel freezes or terminates serverless functions immediately after returning the HTTP response.
   - Dispatch both calls in parallel via `concurrent.futures.ThreadPoolExecutor(max_workers=2)` and wait for completion with bounded `requests` timeouts (`3.5s` Telegram, `3.0s` Supabase) before returning, inside `try/except` blocks so checkout or payment confirmation never fails if either external service errors or times out.

4. **Supabase Security & Zero-PII Broadcast Invariant:**
   - Admin authentication lives in Flask sessions (`admin_users`), not Supabase Auth (`auth.users`). Never expose `orders`, `customers`, or `admin_alerts` directly to browser `postgres_changes` with an anon or publishable key.
   - Enable RLS on `public.admin_alerts` in the PostgreSQL migration (`ALTER TABLE public.admin_alerts ENABLE ROW LEVEL SECURITY;`) with zero `anon`/`authenticated` policies so Supabase PostgREST denies unauthenticated reads while Flask's `postgres` database connection continues working.
   - Derive an unguessable Broadcast channel topic on the server (`HMAC-SHA256(SECRET_KEY, "supabase-admin-alerts-v1")[:24]`, overridable via `SUPABASE_ADMIN_ALERTS_TOPIC`) and serve it only through `@admin_required` endpoint `GET /api/admin/alerts/realtime-config`.
   - Broadcast payload carries **zero PII** (`alertId`, `eventType`, `orderCode`, `status`, `createdAt` only). On receipt, the browser fetches full alert details from Flask (`GET /api/admin/alerts`) with its HttpOnly admin session cookie.
   - Support Supabase's modern `sb_publishable_*` and `sb_secret_*` keys: always send `apikey: <key>` on `POST /realtime/v1/api/broadcast`, and only include `Authorization: Bearer <key>` when using a legacy JWT key starting with `eyJ`.

5. **Exact-Once Idempotency:**
   - Concurrent 3-second KHQR polls from `KhqrPaymentPanel` must never emit duplicate `payment_confirmed` alerts or double-ping Telegram.
   - Guard with both row locking (`with_for_update()` on PostgreSQL) in payment verification/confirmation routes and a unique `dedupe_key` (`order_created:<order_id>`, `payment_confirmed:<order_id>`) on `admin_alerts`.

6. **Telegram HTML Safety:**
   - Always use `parse_mode: "HTML"` and escape every dynamic field (`recipient_name`, `recipient_phone`, `recipient_telegram`, `city_province`, `order_notes`, `product_name`, `size_label`) via `html.escape(..., quote=False)`.

7. **UI & Anti-Slop Direction (`ANTISLOP.md`):**
   - `/admin` operational views run `ENERGY 1 / RHYTHM 1 / MOTION 1`.
   - Zero em dashes and zero spaced double hyphens in UI copy, docs, or comments.
   - Zero decorative pulsing dots or emoji; status indicators represent real connection/read states without glow or animation loops.
   - Minimum 44x44px tap targets on interactive controls, `Escape` closes the alerts panel, explicit loading/empty/error states, WCAG AA contrast (`>= 4.5:1` normal text, `>= 3:1` UI boundaries).

8. **Database Migration Baseline:**
   - Current Alembic head revision: `c7b9e41a2d08` (`apps/api/migrations/versions/c7b9e41a2d08_add_customer_account_fields.py`).
   - New migration revision: `9f4a2e71b3c1` with `down_revision = "c7b9e41a2d08"`.

---

## Task Overview

| Task | Focus | Primary Files |
| :--- | :--- | :--- |
| **Task 1** | `AdminAlert` model and Alembic migration with RLS | `apps/api/app/models/admin_alert.py`, `apps/api/migrations/versions/9f4a2e71b3c1_add_admin_alerts_table.py` |
| **Task 2** | Notification & Supabase Realtime config keys | `apps/api/app/config.py`, `apps/api/.env.example`, `apps/api/tests/conftest.py` |
| **Task 3** | Notification service (Telegram HTML + Supabase Broadcast) | `apps/api/app/services/notifications.py`, `apps/api/tests/test_notifications_service.py` |
| **Task 4** | Hook order creation, KHQR confirmation, and status updates | `apps/api/app/services/orders.py`, `apps/api/app/routes/orders.py`, `apps/api/app/routes/admin_orders.py` |
| **Task 5** | Admin Alerts REST API blueprint (`/api/admin/alerts/*`) | `apps/api/app/routes/admin_alerts.py`, `apps/api/app/__init__.py`, `apps/api/tests/test_admin_alerts_api.py` |
| **Task 6** | `@supabase/supabase-js`, frontend types, API helpers & utilities | `apps/web/package.json`, `apps/web/types/index.ts`, `apps/web/lib/api.ts`, `apps/web/lib/adminAlerts.ts` |
| **Task 7** | `AdminAlertsContext` (Realtime Broadcast + polling fallback) | `apps/web/context/AdminAlertsContext.tsx` |
| **Task 8** | Alerts panel, live toast UI & `/admin` integration | `apps/web/components/admin/AdminAlertsPanel.tsx`, `AdminAlertToast.tsx`, `AdminGuard.tsx`, `orders/page.tsx`, `orders/[id]/page.tsx` |
| **Task 9** | ERD, README runbook & full verification checklist | `docs/DATABASE_ERD.md`, `README.md` |

---

### Task 1: Add `AdminAlert` Model and Alembic Migration (with Supabase RLS)

**Files:**
- Create: `apps/api/app/models/admin_alert.py`
- Modify: `apps/api/app/models/__init__.py`
- Create: `apps/api/migrations/versions/9f4a2e71b3c1_add_admin_alerts_table.py`
- Test: `apps/api/tests/test_models.py`

**Step 1: Write the failing test**

Append to `apps/api/tests/test_models.py` (add `AdminAlert` to the existing model import at the top of the file):

```python
def test_admin_alert_model_and_dedupe_constraint(app):
    customer = Customer(
        full_name="Sophea Chan",
        email="alert-customer@example.com",
        phone="012345678",
    )
    db.session.add(customer)
    db.session.flush()

    order = Order(
        order_code="ORD-20261230-ALERT001",
        tracking_number="TRK-ALERT001",
        customer_id=customer.id,
        recipient_name=customer.full_name,
        recipient_email=customer.email,
        recipient_phone=customer.phone,
        shipping_address="Phnom Penh",
        status="pending_payment",
        subtotal=Decimal("50.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("50.00"),
        total_khr=205000,
    )
    db.session.add(order)
    db.session.flush()

    first = AdminAlert(
        order_id=order.id,
        event_type="order_created",
        dedupe_key=f"order_created:{order.id}",
        title="New order ORD-20261230-ALERT001",
        message="Sophea Chan placed a KHQR order for $50.00.",
        order_code=order.order_code,
        order_status=order.status,
        payment_method="khqr",
        amount_usd=Decimal("50.00"),
        amount_khr=205000,
        customer_name=order.recipient_name,
    )
    db.session.add(first)
    db.session.commit()

    serialized = first.to_dict()
    assert serialized["id"] == first.id
    assert serialized["orderCode"] == "ORD-20261230-ALERT001"
    assert serialized["eventType"] == "order_created"
    assert serialized["isRead"] is False
    assert serialized["amountUsd"] == 50.0
    assert serialized["amountKhr"] == 205000
    assert serialized["telegramSentAt"] is None

    duplicate = AdminAlert(
        order_id=order.id,
        event_type="order_created",
        dedupe_key=f"order_created:{order.id}",
        title="Duplicate",
        message="Duplicate",
        order_code=order.order_code,
        order_status=order.status,
        payment_method="khqr",
        amount_usd=Decimal("50.00"),
        amount_khr=205000,
        customer_name=order.recipient_name,
    )
    db.session.add(duplicate)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()

    bad_event = AdminAlert(
        order_id=order.id,
        event_type="invalid_event",
        dedupe_key=f"invalid:{order.id}",
        title="Invalid",
        message="Invalid",
        order_code=order.order_code,
        order_status=order.status,
        amount_usd=Decimal("50.00"),
        amount_khr=205000,
        customer_name=order.recipient_name,
    )
    db.session.add(bad_event)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()
```

**Step 2: Run test to verify it fails**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_models.py -k admin_alert -v`
Expected: FAIL with `ImportError: cannot import name 'AdminAlert' from 'app.models'`

**Step 3: Create `apps/api/app/models/admin_alert.py` and export it**

Create `apps/api/app/models/admin_alert.py`:

```python
from datetime import datetime, timezone
from app.extensions import db


class AdminAlert(db.Model):
    __tablename__ = "admin_alerts"
    __table_args__ = (
        db.CheckConstraint(
            "event_type IN ('order_created', 'payment_confirmed')",
            name="ck_admin_alerts_event_type_valid",
        ),
        db.CheckConstraint(
            "amount_usd >= 0",
            name="ck_admin_alerts_amount_usd_non_negative",
        ),
        db.CheckConstraint(
            "amount_khr >= 0",
            name="ck_admin_alerts_amount_khr_non_negative",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(
        db.Integer,
        db.ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_type = db.Column(db.String(40), nullable=False)
    # Unique key ensures concurrent KHQR polls never persist duplicate alerts.
    dedupe_key = db.Column(db.String(120), unique=True, nullable=False)
    title = db.Column(db.String(160), nullable=False)
    message = db.Column(db.Text, nullable=False)
    order_code = db.Column(db.String(64), nullable=False, index=True)
    order_status = db.Column(db.String(30), nullable=False)
    payment_method = db.Column(db.String(20), nullable=True)
    amount_usd = db.Column(db.Numeric(10, 2), nullable=False)
    amount_khr = db.Column(db.Integer, nullable=False, default=0)
    customer_name = db.Column(db.String(160), nullable=False)
    is_read = db.Column(db.Boolean, nullable=False, default=False, index=True)
    read_at = db.Column(db.DateTime(timezone=True), nullable=True)
    telegram_sent_at = db.Column(db.DateTime(timezone=True), nullable=True)
    telegram_error = db.Column(db.String(255), nullable=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "orderId": self.order_id,
            "eventType": self.event_type,
            "title": self.title,
            "message": self.message,
            "orderCode": self.order_code,
            "orderStatus": self.order_status,
            "paymentMethod": self.payment_method,
            "amountUsd": float(self.amount_usd),
            "amountKhr": self.amount_khr,
            "customerName": self.customer_name,
            "isRead": self.is_read,
            "readAt": self.read_at.isoformat() if self.read_at else None,
            "telegramSentAt": (
                self.telegram_sent_at.isoformat() if self.telegram_sent_at else None
            ),
            "telegramError": self.telegram_error,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
```

Update `apps/api/app/models/__init__.py`:

```python
from .admin import AdminUser
from .admin_alert import AdminAlert
from .capsule import Capsule
from .category import Category
from .customer import Customer
from .order import Order, OrderItem
from .payment import Payment
from .product import Product, ProductSize

__all__ = [
    "AdminAlert",
    "AdminUser",
    "Capsule",
    "Category",
    "Customer",
    "Order",
    "OrderItem",
    "Payment",
    "Product",
    "ProductSize",
]
```

**Step 4: Create Alembic migration `apps/api/migrations/versions/9f4a2e71b3c1_add_admin_alerts_table.py`**

```python
"""add admin_alerts table with rls

Revision ID: 9f4a2e71b3c1
Revises: c7b9e41a2d08
Create Date: 2026-12-30 19:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "9f4a2e71b3c1"
down_revision = "c7b9e41a2d08"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "admin_alerts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(length=40), nullable=False),
        sa.Column("dedupe_key", sa.String(length=120), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("order_code", sa.String(length=64), nullable=False),
        sa.Column("order_status", sa.String(length=30), nullable=False),
        sa.Column("payment_method", sa.String(length=20), nullable=True),
        sa.Column("amount_usd", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("amount_khr", sa.Integer(), nullable=False),
        sa.Column("customer_name", sa.String(length=160), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("telegram_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("telegram_error", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "event_type IN ('order_created', 'payment_confirmed')",
            name="ck_admin_alerts_event_type_valid",
        ),
        sa.CheckConstraint(
            "amount_usd >= 0",
            name="ck_admin_alerts_amount_usd_non_negative",
        ),
        sa.CheckConstraint(
            "amount_khr >= 0",
            name="ck_admin_alerts_amount_khr_non_negative",
        ),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("dedupe_key", name="uq_admin_alerts_dedupe_key"),
    )
    with op.batch_alter_table("admin_alerts", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_admin_alerts_order_id"), ["order_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_admin_alerts_order_code"), ["order_code"], unique=False)
        batch_op.create_index(batch_op.f("ix_admin_alerts_is_read"), ["is_read"], unique=False)
        batch_op.create_index(batch_op.f("ix_admin_alerts_created_at"), ["created_at"], unique=False)

    # Deny PostgREST reads via anon/authenticated keys while Flask's postgres role keeps access.
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.admin_alerts ENABLE ROW LEVEL SECURITY;")


def downgrade():
    with op.batch_alter_table("admin_alerts", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_admin_alerts_created_at"))
        batch_op.drop_index(batch_op.f("ix_admin_alerts_is_read"))
        batch_op.drop_index(batch_op.f("ix_admin_alerts_order_code"))
        batch_op.drop_index(batch_op.f("ix_admin_alerts_order_id"))
    op.drop_table("admin_alerts")
```

**Step 5: Run tests and verify Alembic head**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_models.py -k admin_alert -v; .\.venv\Scripts\flask.exe --app wsgi db heads`
Expected: `1 passed` and `9f4a2e71b3c1 (head)`

**Step 6: Commit**

```powershell
git add apps/api/app/models/admin_alert.py apps/api/app/models/__init__.py apps/api/migrations/versions/9f4a2e71b3c1_add_admin_alerts_table.py apps/api/tests/test_models.py
git commit -m "feat(db): add admin_alerts model and rls migration"
```

---

### Task 2: Add Notification & Supabase Realtime Config Keys

**Files:**
- Modify: `apps/api/app/config.py`
- Modify: `apps/api/.env.example`
- Modify: `apps/api/tests/conftest.py`
- Create: `apps/api/tests/test_notifications_service.py`

**Step 1: Write the failing config parsing tests**

Create `apps/api/tests/test_notifications_service.py`:

```python
from app.config import build_config


def test_build_config_parses_telegram_and_supabase_env(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "1001, 1002 ,")
    monkeypatch.delenv("TELEGRAM_ADMIN_CHAT_ID", raising=False)
    monkeypatch.setenv("APP_PUBLIC_URL", "https://clothesdev.example.com/")
    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co/")
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_ANON_KEY", "legacy-anon-token")
    monkeypatch.delenv("SUPABASE_SECRET_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "legacy-service-token")
    monkeypatch.setenv("SUPABASE_ADMIN_ALERTS_TOPIC", "custom-admin-topic")

    cfg = build_config()
    assert cfg["TELEGRAM_BOT_TOKEN"] == "123456:TEST_TOKEN"
    assert cfg["TELEGRAM_ADMIN_CHAT_IDS"] == ["1001", "1002"]
    assert cfg["APP_PUBLIC_URL"] == "https://clothesdev.example.com"
    assert cfg["SUPABASE_URL"] == "https://demo.supabase.co"
    assert cfg["SUPABASE_PUBLISHABLE_KEY"] == "legacy-anon-token"
    assert cfg["SUPABASE_SECRET_KEY"] == "legacy-service-token"
    assert cfg["SUPABASE_ADMIN_ALERTS_TOPIC"] == "custom-admin-topic"


def test_build_config_supports_single_chat_id_fallback(monkeypatch):
    monkeypatch.delenv("TELEGRAM_ADMIN_CHAT_IDS", raising=False)
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_ID", "999888")

    cfg = build_config()
    assert cfg["TELEGRAM_ADMIN_CHAT_IDS"] == ["999888"]
```

**Step 2: Run test to verify it fails**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_notifications_service.py -v`
Expected: FAIL with `KeyError: 'TELEGRAM_BOT_TOKEN'`

**Step 3: Update `apps/api/app/config.py`, `apps/api/.env.example`, and `apps/api/tests/conftest.py`**

In `apps/api/app/config.py`, inside `build_config()` add before `return`:

```python
    telegram_chat_raw = os.getenv("TELEGRAM_ADMIN_CHAT_IDS") or os.getenv(
        "TELEGRAM_ADMIN_CHAT_ID", ""
    )
    telegram_chat_ids = [
        chat_id.strip() for chat_id in telegram_chat_raw.split(",") if chat_id.strip()
    ]
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    supabase_publishable_key = (
        os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY") or ""
    ).strip()
    supabase_secret_key = (
        os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or ""
    ).strip()
    app_public_url = os.getenv("APP_PUBLIC_URL", "").strip().rstrip("/")
```

And add these keys to the returned dict in `build_config()`:

```python
        "APP_PUBLIC_URL": app_public_url,
        "TELEGRAM_BOT_TOKEN": os.getenv("TELEGRAM_BOT_TOKEN", "").strip(),
        "TELEGRAM_ADMIN_CHAT_IDS": telegram_chat_ids,
        "SUPABASE_URL": supabase_url,
        "SUPABASE_PUBLISHABLE_KEY": supabase_publishable_key,
        "SUPABASE_SECRET_KEY": supabase_secret_key,
        "SUPABASE_ADMIN_ALERTS_TOPIC": os.getenv(
            "SUPABASE_ADMIN_ALERTS_TOPIC", ""
        ).strip(),
```

Append to `apps/api/.env.example`:

```dotenv
APP_PUBLIC_URL=http://localhost:3000
TELEGRAM_BOT_TOKEN=
# Comma-separated Telegram chat IDs for admin order alerts.
TELEGRAM_ADMIN_CHAT_IDS=
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
# Optional override; defaults to an HMAC-SHA256 topic derived from SECRET_KEY.
SUPABASE_ADMIN_ALERTS_TOPIC=
```

In `apps/api/tests/conftest.py`, add inside the `create_app({...})` config dict so tests never hit external endpoints by accident:

```python
            "APP_PUBLIC_URL": "",
            "TELEGRAM_BOT_TOKEN": "",
            "TELEGRAM_ADMIN_CHAT_IDS": [],
            "SUPABASE_URL": "",
            "SUPABASE_PUBLISHABLE_KEY": "",
            "SUPABASE_SECRET_KEY": "",
            "SUPABASE_ADMIN_ALERTS_TOPIC": "",
```

**Step 4: Run tests to verify they pass**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_notifications_service.py -v`
Expected: `2 passed`

**Step 5: Commit**

```powershell
git add apps/api/app/config.py apps/api/.env.example apps/api/tests/conftest.py apps/api/tests/test_notifications_service.py
git commit -m "feat(api): add telegram and supabase realtime config keys"
```

---

### Task 3: Implement Notification Service (Telegram Bot HTML + Supabase Realtime Broadcast)

**Files:**
- Create: `apps/api/app/services/notifications.py`
- Modify: `apps/api/tests/test_notifications_service.py`

**Step 1: Write the failing unit tests**

Append to `apps/api/tests/test_notifications_service.py`:

```python
from decimal import Decimal
from unittest.mock import MagicMock
import requests
from app.extensions import db
from app.models import AdminAlert, Customer, Order, OrderItem, Payment
from app.services import notifications as notif_service


def _create_sample_order(
    *,
    name: str = "Dara <script>alert(1)</script>",
    payment_method: str = "khqr",
    status: str = "pending_payment",
) -> Order:
    customer = Customer(
        full_name=name,
        email="dara-notif@example.com",
        phone="012345678",
        telegram="@dara_kh",
    )
    db.session.add(customer)
    db.session.flush()

    order = Order(
        order_code="ORD-20261230-NOTIF01",
        tracking_number="TRK-NOTIF01",
        customer_id=customer.id,
        recipient_name=name,
        recipient_email=customer.email,
        recipient_phone=customer.phone,
        recipient_telegram=customer.telegram,
        shipping_address="House #10, Phnom Penh",
        city_province="Phnom Penh",
        order_notes="Call <b>before</b> arrival",
        shipping_method="phnom_penh_express",
        status=status,
        subtotal=Decimal("40.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("40.00"),
        total_khr=164000,
    )
    order.items.append(
        OrderItem(
            product_name="Heavyweight <b>Tee</b>",
            product_thumbnail="/img.webp",
            size_label="L",
            unit_price=Decimal("40.00"),
            quantity=1,
            line_total=Decimal("40.00"),
        )
    )
    order.payments.append(
        Payment(
            method=payment_method,
            provider="bakong_khqr" if payment_method == "khqr" else "cash_on_delivery",
            status="paid" if status == "paid" else "pending",
            amount_usd=Decimal("40.00"),
            amount_khr=164000,
            currency="KHR",
        )
    )
    db.session.add(order)
    db.session.commit()
    return order


def test_format_order_telegram_html_escapes_user_fields(app):
    order = _create_sample_order()
    html_text = notif_service.format_order_telegram_html(
        order,
        "order_created",
        app_public_url="https://shop.example.com",
    )
    assert "ORD-20261230-NOTIF01" in html_text
    assert "<script>" not in html_text
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_text
    assert "Heavyweight &lt;b&gt;Tee&lt;/b&gt;" in html_text
    assert "Call &lt;b&gt;before&lt;/b&gt; arrival" in html_text
    assert "https://shop.example.com/admin/orders/ORD-20261230-NOTIF01" in html_text


def test_emit_order_alert_is_idempotent_and_sends_zero_pii_broadcast(app, monkeypatch):
    order = _create_sample_order()
    calls = []

    def fake_post(url, json=None, headers=None, timeout=None):
        calls.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        resp = MagicMock()
        resp.ok = True
        resp.status_code = 200
        resp.text = "{}"
        return resp

    monkeypatch.setattr(requests, "post", fake_post)
    config = {
        "SECRET_KEY": "test-secret",
        "APP_PUBLIC_URL": "https://shop.example.com",
        "TELEGRAM_BOT_TOKEN": "123:abc",
        "TELEGRAM_ADMIN_CHAT_IDS": ["111", "222"],
        "SUPABASE_URL": "https://proj.supabase.co",
        "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_demo",
        "SUPABASE_SECRET_KEY": "sb_secret_demo",
        "SUPABASE_ADMIN_ALERTS_TOPIC": "",
    }

    first = notif_service.emit_order_alert(order, "order_created", config)
    second = notif_service.emit_order_alert(order, "order_created", config)

    assert first is not None
    assert second is None
    assert db.session.query(AdminAlert).count() == 1
    assert first.telegram_sent_at is not None
    assert first.telegram_error is None

    tg_calls = [c for c in calls if "api.telegram.org" in c["url"]]
    sb_calls = [c for c in calls if "supabase.co/realtime/v1/api/broadcast" in c["url"]]
    assert len(tg_calls) == 2
    assert len(sb_calls) == 1

    sb_headers = sb_calls[0]["headers"]
    assert sb_headers["apikey"] == "sb_secret_demo"
    assert "Authorization" not in sb_headers

    sb_payload = sb_calls[0]["json"]["messages"][0]["payload"]
    assert set(sb_payload.keys()) == {
        "alertId",
        "eventType",
        "orderCode",
        "status",
        "createdAt",
    }
    assert "dara-notif@example.com" not in str(sb_payload)
    assert "012345678" not in str(sb_payload)


def test_supabase_broadcast_adds_bearer_header_for_legacy_jwt_key(monkeypatch):
    captured = {}

    def fake_post(url, json=None, headers=None, timeout=None):
        captured["headers"] = headers
        resp = MagicMock()
        resp.ok = True
        resp.status_code = 202
        return resp

    monkeypatch.setattr(requests, "post", fake_post)
    config = {
        "SECRET_KEY": "test-secret",
        "SUPABASE_URL": "https://proj.supabase.co",
        "SUPABASE_SECRET_KEY": "eyJhbGciOiJIUzI1NiJ9.legacy.sig",
        "SUPABASE_ADMIN_ALERTS_TOPIC": "topic-1",
    }

    ok = notif_service.publish_supabase_admin_signal(
        "admin_alert",
        {"eventType": "order_created"},
        config,
    )
    assert ok is True
    assert captured["headers"]["apikey"] == "eyJhbGciOiJIUzI1NiJ9.legacy.sig"
    assert (
        captured["headers"]["Authorization"]
        == "Bearer eyJhbGciOiJIUzI1NiJ9.legacy.sig"
    )


def test_emit_order_alert_records_telegram_error_without_raising(app, monkeypatch):
    order = _create_sample_order()

    def failing_post(url, json=None, headers=None, timeout=None):
        raise requests.Timeout("timed out")

    monkeypatch.setattr(requests, "post", failing_post)
    config = {
        "SECRET_KEY": "test-secret",
        "TELEGRAM_BOT_TOKEN": "123:abc",
        "TELEGRAM_ADMIN_CHAT_IDS": ["111"],
        "SUPABASE_URL": "https://proj.supabase.co",
        "SUPABASE_SECRET_KEY": "sb_secret_demo",
        "SUPABASE_ADMIN_ALERTS_TOPIC": "",
    }

    alert = notif_service.emit_order_alert(order, "order_created", config)
    assert alert is not None
    assert alert.telegram_sent_at is None
    assert alert.telegram_error is not None
    assert "timed out" in alert.telegram_error.lower()
```

**Step 2: Run tests to verify they fail**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_notifications_service.py -v`
Expected: FAIL with `ImportError: cannot import name 'notifications' from 'app.services'`

**Step 3: Create `apps/api/app/services/notifications.py`**

```python
import hashlib
import hmac
import html
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit
import requests
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import AdminAlert, Order

logger = logging.getLogger(__name__)

TELEGRAM_TIMEOUT_SECONDS = 3.5
SUPABASE_BROADCAST_TIMEOUT_SECONDS = 3.0
ADMIN_ALERT_EVENT_NAME = "admin_alert"
MAX_TELEGRAM_LINE_ITEMS = 6

EVENT_TITLES = {
    "order_created": "New order",
    "payment_confirmed": "Payment confirmed",
}


def is_telegram_configured(config: dict) -> bool:
    token = str(config.get("TELEGRAM_BOT_TOKEN") or "").strip()
    chat_ids = config.get("TELEGRAM_ADMIN_CHAT_IDS") or []
    return bool(token and chat_ids)


def is_supabase_realtime_configured(config: dict) -> bool:
    url = str(config.get("SUPABASE_URL") or "").strip()
    publishable = str(config.get("SUPABASE_PUBLISHABLE_KEY") or "").strip()
    secret = str(config.get("SUPABASE_SECRET_KEY") or "").strip()
    return bool(url and publishable and secret)


def get_admin_alerts_topic(config: dict) -> str:
    explicit = str(config.get("SUPABASE_ADMIN_ALERTS_TOPIC") or "").strip()
    if explicit:
        return explicit
    secret = str(config.get("SECRET_KEY") or "dev-secret-change-me").encode("utf-8")
    digest = hmac.new(secret, b"supabase-admin-alerts-v1", hashlib.sha256).hexdigest()
    return f"admin-alerts-{digest[:24]}"


def _build_admin_order_url(order_code: str, app_public_url: str) -> str:
    cleaned = (app_public_url or "").strip().rstrip("/")
    if not cleaned:
        return ""
    parsed = urlsplit(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    return f"{cleaned}/admin/orders/{quote(order_code, safe='')}"


def _esc(value: str | None) -> str:
    return html.escape(str(value or ""), quote=False)


def _format_alert_summary(order: Order, event_type: str) -> tuple[str, str]:
    payment = order.latest_payment
    method = (payment.method if payment is not None else "unknown").upper()
    total_usd = f"${float(order.total):.2f}"
    total_khr = f"{int(order.total_khr or 0):,} KHR"
    title_prefix = EVENT_TITLES.get(event_type, "Order update")
    title = f"{title_prefix}: {order.order_code}"
    if event_type == "payment_confirmed":
        message = (
            f"{order.recipient_name} confirmed {method} payment of "
            f"{total_usd} ({total_khr})."
        )
    else:
        message = (
            f"{order.recipient_name} placed a {method} order for "
            f"{total_usd} ({total_khr})."
        )
    return title[:160], message


def format_order_telegram_html(
    order: Order,
    event_type: str,
    app_public_url: str = "",
) -> str:
    payment = order.latest_payment
    method = (payment.method if payment is not None else "unknown").upper()
    heading = "Payment Confirmed" if event_type == "payment_confirmed" else "New Order"
    lines = [
        f"<b>{heading}: {_esc(order.order_code)}</b>",
        f"Status: {_esc(order.status)} | Payment: {_esc(method)}",
        f"Total: <b>${float(order.total):.2f}</b> ({int(order.total_khr or 0):,} KHR)",
        "",
        f"Customer: {_esc(order.recipient_name)}",
        f"Phone: {_esc(order.recipient_phone)}",
    ]
    if order.recipient_telegram:
        lines.append(f"Telegram: {_esc(order.recipient_telegram)}")
    lines.append(f"Destination: {_esc(order.city_province)}")

    items = list(order.items or [])
    if items:
        lines.append("")
        lines.append("<b>Items</b>")
        for item in items[:MAX_TELEGRAM_LINE_ITEMS]:
            size_part = f" ({_esc(item.size_label)})" if item.size_label else ""
            lines.append(
                f"- {_esc(item.product_name)}{size_part} x{item.quantity} "
                f"(${float(item.line_total):.2f})"
            )
        remaining = len(items) - MAX_TELEGRAM_LINE_ITEMS
        if remaining > 0:
            lines.append(f"- and {remaining} more item(s)")

    if order.order_notes:
        lines.append("")
        lines.append(f"Note: {_esc(order.order_notes[:300])}")

    admin_url = _build_admin_order_url(order.order_code, app_public_url)
    if admin_url:
        lines.append("")
        lines.append(f'<a href="{html.escape(admin_url, quote=True)}">Open in Admin Portal</a>')

    return "\n".join(lines)


def send_telegram_message(text_html: str, config: dict) -> tuple[bool, str | None]:
    token = str(config.get("TELEGRAM_BOT_TOKEN") or "").strip()
    chat_ids = list(config.get("TELEGRAM_ADMIN_CHAT_IDS") or [])
    if not token or not chat_ids:
        return False, "Telegram bot credentials are not configured."

    endpoint = f"https://api.telegram.org/bot{token}/sendMessage"
    errors: list[str] = []
    sent_any = False

    for chat_id in chat_ids:
        try:
            response = requests.post(
                endpoint,
                json={
                    "chat_id": chat_id,
                    "text": text_html,
                    "parse_mode": "HTML",
                    "disable_web_page_preview": True,
                },
                timeout=TELEGRAM_TIMEOUT_SECONDS,
            )
            if response.ok:
                sent_any = True
            else:
                errors.append(f"chat {chat_id}: HTTP {response.status_code}")
        except requests.RequestException as exc:
            errors.append(f"chat {chat_id}: {exc}")

    if sent_any and not errors:
        return True, None
    error_summary = "; ".join(errors)[:255] if errors else "Telegram send failed."
    logger.warning("Telegram alert delivery issue: %s", error_summary)
    return sent_any, error_summary


def publish_supabase_admin_signal(
    event_name: str,
    payload: dict,
    config: dict,
) -> bool:
    supabase_url = str(config.get("SUPABASE_URL") or "").strip().rstrip("/")
    secret_key = str(config.get("SUPABASE_SECRET_KEY") or "").strip()
    if not supabase_url or not secret_key:
        return False

    headers = {
        "apikey": secret_key,
        "Content-Type": "application/json",
    }
    # Legacy JWT service_role keys accept Authorization Bearer; opaque sb_secret_ keys use apikey only.
    if secret_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {secret_key}"

    topic = get_admin_alerts_topic(config)
    endpoint = f"{supabase_url}/realtime/v1/api/broadcast"

    try:
        response = requests.post(
            endpoint,
            headers=headers,
            json={
                "messages": [
                    {
                        "topic": topic,
                        "event": event_name,
                        "payload": payload,
                    }
                ]
            },
            timeout=SUPABASE_BROADCAST_TIMEOUT_SECONDS,
        )
        if not response.ok:
            logger.warning(
                "Supabase Broadcast returned HTTP %s for topic %s",
                response.status_code,
                topic,
            )
            return False
        return True
    except requests.RequestException as exc:
        logger.warning("Supabase Broadcast failed: %s", exc)
        return False


def emit_order_alert(order: Order, event_type: str, config: dict) -> AdminAlert | None:
    dedupe_key = f"{event_type}:{order.id}"
    title, message = _format_alert_summary(order, event_type)
    payment = order.latest_payment

    alert = AdminAlert(
        order_id=order.id,
        event_type=event_type,
        dedupe_key=dedupe_key,
        title=title,
        message=message,
        order_code=order.order_code,
        order_status=order.status,
        payment_method=payment.method if payment is not None else None,
        amount_usd=order.total,
        amount_khr=order.total_khr,
        customer_name=order.recipient_name,
    )
    db.session.add(alert)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return None

    # Keep broadcast payload free of PII; browser re-fetches full data via Flask cookie session.
    signal_payload = {
        "alertId": alert.id,
        "eventType": event_type,
        "orderCode": order.order_code,
        "status": order.status,
        "createdAt": alert.created_at.isoformat() if alert.created_at else None,
    }
    should_send_telegram = is_telegram_configured(config)
    telegram_html = (
        format_order_telegram_html(
            order,
            event_type,
            app_public_url=str(config.get("APP_PUBLIC_URL") or ""),
        )
        if should_send_telegram
        else ""
    )

    tg_result: tuple[bool, str | None] | None = None
    # Wait for both bounded HTTP calls before returning so Vercel serverless does not drop them.
    with ThreadPoolExecutor(max_workers=2) as executor:
        tg_future = (
            executor.submit(send_telegram_message, telegram_html, config)
            if should_send_telegram
            else None
        )
        sb_future = executor.submit(
            publish_supabase_admin_signal,
            ADMIN_ALERT_EVENT_NAME,
            signal_payload,
            config,
        )
        if tg_future is not None:
            tg_result = tg_future.result()
        sb_future.result()

    if tg_result is not None:
        sent_ok, err = tg_result
        if sent_ok:
            alert.telegram_sent_at = datetime.now(timezone.utc)
        alert.telegram_error = err
        db.session.commit()

    return alert


def emit_order_status_signal(order: Order, config: dict) -> bool:
    payload = {
        "alertId": None,
        "eventType": "order_status_updated",
        "orderCode": order.order_code,
        "status": order.status,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    return publish_supabase_admin_signal(ADMIN_ALERT_EVENT_NAME, payload, config)
```

**Step 4: Run tests to verify they pass**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_notifications_service.py -v`
Expected: `6 passed`

**Step 5: Commit**

```powershell
git add apps/api/app/services/notifications.py apps/api/tests/test_notifications_service.py
git commit -m "feat(api): add telegram and supabase broadcast notification service"
```

---

### Task 4: Hook Order Creation, KHQR Payment Confirmation, and Admin Status Updates

**Files:**
- Modify: `apps/api/app/services/orders.py`
- Modify: `apps/api/app/routes/orders.py`
- Modify: `apps/api/app/routes/admin_orders.py`
- Test: `apps/api/tests/test_orders_api.py`, `apps/api/tests/test_admin_orders_api.py`

**Step 1: Write the failing integration tests**

Append to `apps/api/tests/test_orders_api.py`:

```python
def test_order_creation_and_khqr_confirm_emit_idempotent_admin_alerts(
    app, client, monkeypatch
):
    from app.models import AdminAlert
    from app.services import notifications as notif_service

    _seed(monkeypatch)
    emitted = []
    monkeypatch.setattr(
        notif_service,
        "send_telegram_message",
        lambda text, cfg: (emitted.append(("tg", text)) or True, None),
    )
    monkeypatch.setattr(
        notif_service,
        "publish_supabase_admin_signal",
        lambda event, payload, cfg: emitted.append(("sb", payload)) or True,
    )
    app.config["TELEGRAM_BOT_TOKEN"] = "123:test"
    app.config["TELEGRAM_ADMIN_CHAT_IDS"] = ["1001"]

    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    body = resp.get_json()
    order_code = body["order"]["id"]
    token = body["receiptToken"]

    created_alerts = db.session.query(AdminAlert).filter_by(order_code=order_code).all()
    assert len(created_alerts) == 1
    assert created_alerts[0].event_type == "order_created"

    confirm_1 = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    confirm_2 = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    assert confirm_1.status_code == 200
    assert confirm_2.status_code == 200

    all_alerts = (
        db.session.query(AdminAlert)
        .filter_by(order_code=order_code)
        .order_by(AdminAlert.id.asc())
        .all()
    )
    assert [a.event_type for a in all_alerts] == ["order_created", "payment_confirmed"]
    assert len([e for e in emitted if e[0] == "tg"]) == 2
```

Append to `apps/api/tests/test_admin_orders_api.py`:

```python
def test_admin_order_status_update_emits_signal_without_unread_alert(
    app, client, monkeypatch
):
    from app.models import AdminAlert
    from app.services import notifications as notif_service

    _seed_and_login(client, monkeypatch)
    signals = []
    monkeypatch.setattr(
        notif_service,
        "publish_supabase_admin_signal",
        lambda event, payload, cfg: signals.append((event, payload)) or True,
    )

    resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Maly Sok",
                "email": "maly@example.com",
                "phone": "012444555",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Chamkar Mon",
                "streetAddress": "House #5, St 450",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "cod",
            },
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    order_code = resp.get_json()["order"]["id"]
    initial_alert_count = db.session.query(AdminAlert).count()

    patch_resp = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "shipped"},
    )
    assert patch_resp.status_code == 200
    assert db.session.query(AdminAlert).count() == initial_alert_count
    assert signals[-1][1]["eventType"] == "order_status_updated"
    assert signals[-1][1]["orderCode"] == order_code
    assert signals[-1][1]["status"] == "shipped"
```

**Step 2: Run tests to verify they fail**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_orders_api.py -k admin_alerts -v; .\.venv\Scripts\pytest.exe tests\test_admin_orders_api.py -k without_unread_alert -v`
Expected: FAIL because no `AdminAlert` records or signals are emitted yet.

**Step 3: Wire notification hooks cleanly**

In `apps/api/app/services/orders.py`:
1. Add import: `from app.services.notifications import emit_order_alert`
2. Right after `db.session.commit()` inside `create_order` (line ~551), add:
   ```python
   emit_order_alert(order, "order_created", config)
   ```

In `apps/api/app/routes/orders.py`:
1. Add import: `from app.services.notifications import emit_order_alert`
2. In `verify_order_khqr` and `confirm_order_khqr_demo`, lock the order row on PostgreSQL before checking `payment.status` so concurrent requests cannot race:
   ```python
   def _get_order_for_update(order_code: str):
       if db.engine.dialect.name != "postgresql":
           return get_order_by_code(order_code)
       return (
           db.session.query(Order)
           .filter_by(order_code=order_code)
           .with_for_update()
           .first()
       )
   ```
   (Import `Order` from `app.models` in `apps/api/app/routes/orders.py`.)
3. In `verify_order_khqr`, use `_get_order_for_update(order_code)` and after committing `payment.status = "paid"`, call:
   ```python
   if verification.get("paid"):
       payment.status = "paid"
       payment.paid_at = datetime.now(timezone.utc)
       order.status = "paid"
       db.session.commit()
       emit_order_alert(order, "payment_confirmed", current_app.config)
   ```
4. In `confirm_order_khqr_demo`, use `_get_order_for_update(order_code)`, track `newly_paid`:
   ```python
   newly_paid = False
   if payment.status != "paid":
       payment.status = "paid"
       payment.external_ref = payment.external_ref or f"DEMO-{order.order_code}"
       payment.paid_at = datetime.now(timezone.utc)
       order.status = "paid"
       db.session.commit()
       newly_paid = True

   if newly_paid:
       emit_order_alert(order, "payment_confirmed", current_app.config)
   ```

In `apps/api/app/routes/admin_orders.py`:
1. Add import: `from app.services.notifications import emit_order_status_signal`
2. In `update_admin_order_status`, right after `updated = update_order_status(...)`:
   ```python
   emit_order_status_signal(updated, current_app.config)
   ```

**Step 4: Run tests to verify they pass**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_orders_api.py tests\test_admin_orders_api.py -v`
Expected: ALL pass.

**Step 5: Commit**

```powershell
git add apps/api/app/services/orders.py apps/api/app/routes/orders.py apps/api/app/routes/admin_orders.py apps/api/tests/test_orders_api.py apps/api/tests/test_admin_orders_api.py
git commit -m "feat(api): emit order and payment alerts with row-locked idempotency"
```

---

### Task 5: Add Admin Alerts REST API Blueprint (`/api/admin/alerts/*`)

**Files:**
- Create: `apps/api/app/routes/admin_alerts.py`
- Modify: `apps/api/app/__init__.py`
- Create: `apps/api/tests/test_admin_alerts_api.py`

**Step 1: Write the failing API tests**

Create `apps/api/tests/test_admin_alerts_api.py`:

```python
from app.extensions import db
from app.models import AdminAlert
from app.seed import seed_database
from app.services import notifications as notif_service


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


def _create_order(client):
    resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Sokha Lim",
                "email": "sokha@example.com",
                "phone": "012888999",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Daun Penh",
                "streetAddress": "House #1, St 19",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    return resp.get_json()


def test_admin_alerts_endpoints_require_auth(app, client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    seed_database()

    assert client.get("/api/admin/alerts").status_code == 401
    assert client.get("/api/admin/alerts/realtime-config").status_code == 401
    assert client.patch("/api/admin/alerts/1/read").status_code == 401
    assert client.post("/api/admin/alerts/read-all").status_code == 401
    assert client.post("/api/admin/alerts/test-telegram").status_code == 401


def test_admin_alerts_list_mark_read_and_read_all(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    first = _create_order(client)
    second = _create_order(client)

    list_resp = client.get("/api/admin/alerts")
    assert list_resp.status_code == 200
    body = list_resp.get_json()
    assert body["total"] == 2
    assert body["unreadCount"] == 2
    assert body["telegramConfigured"] is False
    assert body["realtimeEnabled"] is False
    assert [a["orderCode"] for a in body["alerts"]] == [
        second["order"]["id"],
        first["order"]["id"],
    ]

    first_alert_id = body["alerts"][0]["id"]
    mark_resp = client.patch(f"/api/admin/alerts/{first_alert_id}/read")
    assert mark_resp.status_code == 200
    assert mark_resp.get_json()["alert"]["isRead"] is True
    assert mark_resp.get_json()["unreadCount"] == 1

    unread_only = client.get("/api/admin/alerts?unread_only=true")
    assert unread_only.status_code == 200
    assert len(unread_only.get_json()["alerts"]) == 1

    read_all_resp = client.post("/api/admin/alerts/read-all")
    assert read_all_resp.status_code == 200
    assert read_all_resp.get_json()["unreadCount"] == 0
    assert db.session.query(AdminAlert).filter_by(is_read=False).count() == 0

    missing_resp = client.patch("/api/admin/alerts/999999/read")
    assert missing_resp.status_code == 404


def test_admin_alerts_realtime_config_and_origin_guard(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    disabled = client.get("/api/admin/alerts/realtime-config")
    assert disabled.status_code == 200
    assert disabled.get_json()["enabled"] is False

    app.config["SUPABASE_URL"] = "https://proj.supabase.co"
    app.config["SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_demo"
    app.config["SUPABASE_SECRET_KEY"] = "sb_secret_demo"
    enabled = client.get("/api/admin/alerts/realtime-config")
    assert enabled.status_code == 200
    cfg = enabled.get_json()
    assert cfg["enabled"] is True
    assert cfg["supabaseUrl"] == "https://proj.supabase.co"
    assert cfg["supabaseKey"] == "sb_publishable_demo"
    assert cfg["channelTopic"].startswith("admin-alerts-")
    assert cfg["eventName"] == "admin_alert"

    blocked = client.post(
        "/api/admin/alerts/read-all",
        headers={"Origin": "https://evil.example.com"},
    )
    assert blocked.status_code == 403


def test_admin_alerts_test_telegram_endpoint(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    unconfigured = client.post("/api/admin/alerts/test-telegram")
    assert unconfigured.status_code == 400

    app.config["TELEGRAM_BOT_TOKEN"] = "123:test"
    app.config["TELEGRAM_ADMIN_CHAT_IDS"] = ["1001"]

    monkeypatch.setattr(
        notif_service,
        "send_telegram_message",
        lambda text, cfg: (False, "HTTP 401"),
    )
    failed = client.post("/api/admin/alerts/test-telegram")
    assert failed.status_code == 502

    monkeypatch.setattr(
        notif_service,
        "send_telegram_message",
        lambda text, cfg: (True, None),
    )
    ok = client.post("/api/admin/alerts/test-telegram")
    assert ok.status_code == 200
    assert ok.get_json() == {"ok": True}
```

**Step 2: Run tests to verify they fail**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_admin_alerts_api.py -v`
Expected: FAIL with 404 responses on `/api/admin/alerts*`

**Step 3: Create `apps/api/app/routes/admin_alerts.py` and register blueprint**

Create `apps/api/app/routes/admin_alerts.py`:

```python
from datetime import datetime, timezone
from flask import Blueprint, current_app, jsonify, request
from app.extensions import db
from app.models import AdminAlert
from app.routes.admin_auth import admin_required
from app.services import notifications as notif_service

admin_alerts_bp = Blueprint("admin_alerts", __name__, url_prefix="/api/admin/alerts")


def _unread_count() -> int:
    return db.session.query(AdminAlert).filter_by(is_read=False).count()


@admin_alerts_bp.get("")
@admin_required
def list_admin_alerts():
    raw_limit = request.args.get("limit", "25").strip()
    try:
        limit = int(raw_limit)
    except ValueError:
        return jsonify({"error": "limit must be an integer."}), 400
    if limit < 1 or limit > 50:
        return jsonify({"error": "limit must be between 1 and 50."}), 400

    unread_only = (request.args.get("unread_only") or "").strip().lower() in (
        "1",
        "true",
        "yes",
    )
    query = db.session.query(AdminAlert)
    if unread_only:
        query = query.filter_by(is_read=False)

    total = query.count()
    alerts = (
        query.order_by(AdminAlert.created_at.desc(), AdminAlert.id.desc())
        .limit(limit)
        .all()
    )
    return (
        jsonify(
            {
                "alerts": [alert.to_dict() for alert in alerts],
                "total": total,
                "unreadCount": _unread_count(),
                "telegramConfigured": notif_service.is_telegram_configured(
                    current_app.config
                ),
                "realtimeEnabled": notif_service.is_supabase_realtime_configured(
                    current_app.config
                ),
            }
        ),
        200,
    )


@admin_alerts_bp.get("/realtime-config")
@admin_required
def get_admin_alerts_realtime_config():
    enabled = notif_service.is_supabase_realtime_configured(current_app.config)
    if not enabled:
        return (
            jsonify(
                {
                    "enabled": False,
                    "supabaseUrl": None,
                    "supabaseKey": None,
                    "channelTopic": None,
                    "eventName": notif_service.ADMIN_ALERT_EVENT_NAME,
                }
            ),
            200,
        )

    return (
        jsonify(
            {
                "enabled": True,
                "supabaseUrl": current_app.config["SUPABASE_URL"],
                "supabaseKey": current_app.config["SUPABASE_PUBLISHABLE_KEY"],
                "channelTopic": notif_service.get_admin_alerts_topic(
                    current_app.config
                ),
                "eventName": notif_service.ADMIN_ALERT_EVENT_NAME,
            }
        ),
        200,
    )


@admin_alerts_bp.patch("/<int:alert_id>/read")
@admin_required
def mark_admin_alert_read(alert_id: int):
    alert = db.session.get(AdminAlert, alert_id)
    if alert is None:
        return jsonify({"error": "Alert not found"}), 404

    if not alert.is_read:
        alert.is_read = True
        alert.read_at = datetime.now(timezone.utc)
        db.session.commit()

    return jsonify({"alert": alert.to_dict(), "unreadCount": _unread_count()}), 200


@admin_alerts_bp.post("/read-all")
@admin_required
def mark_all_admin_alerts_read():
    now = datetime.now(timezone.utc)
    updated = (
        db.session.query(AdminAlert)
        .filter_by(is_read=False)
        .update({"is_read": True, "read_at": now}, synchronize_session=False)
    )
    db.session.commit()
    return jsonify({"updated": int(updated), "unreadCount": 0}), 200


@admin_alerts_bp.post("/test-telegram")
@admin_required
def send_test_telegram_alert():
    if not notif_service.is_telegram_configured(current_app.config):
        return (
            jsonify({"error": "Telegram bot token and admin chat IDs are not configured."}),
            400,
        )

    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    sent_ok, err = notif_service.send_telegram_message(
        f"<b>ClothesDev Test Alert</b>\nTelegram admin notifications are active ({timestamp}).",
        current_app.config,
    )
    if not sent_ok:
        return jsonify({"error": err or "Telegram rejected the test message."}), 502
    return jsonify({"ok": True}), 200
```

Register `admin_alerts_bp` in `apps/api/app/__init__.py`:

```python
    from app.routes.admin_alerts import admin_alerts_bp
```
and
```python
    app.register_blueprint(admin_alerts_bp)
```

**Step 4: Run tests to verify they pass**

Run: `cd apps\api; .\.venv\Scripts\pytest.exe tests\test_admin_alerts_api.py -v`
Expected: `4 passed`

**Step 5: Commit**

```powershell
git add apps/api/app/routes/admin_alerts.py apps/api/app/__init__.py apps/api/tests/test_admin_alerts_api.py
git commit -m "feat(api): add admin alerts endpoints and realtime config route"
```

---

### Task 6: Install `@supabase/supabase-js`, Add Frontend Types, API Helpers & Utilities

**Files:**
- Modify: `apps/web/package.json`
- Modify: `apps/web/types/index.ts`
- Modify: `apps/web/lib/api.ts`
- Create: `apps/web/lib/adminAlerts.ts`
- Create: `apps/web/lib/__tests__/adminAlerts.test.ts`

**Step 1: Install `@supabase/supabase-js`**

Run: `cd apps\web; npm install @supabase/supabase-js`
Expected: `@supabase/supabase-js` added to `apps/web/package.json` dependencies.

**Step 2: Write the failing unit tests**

Create `apps/web/lib/__tests__/adminAlerts.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import {
  formatAlertRelativeTime,
  getAlertEventLabel,
  mergeIncomingAlerts,
} from "../adminAlerts";
import type { AdminAlert } from "@/types";

function makeAlert(overrides: Partial<AdminAlert>): AdminAlert {
  return {
    id: 1,
    orderId: 10,
    eventType: "order_created",
    title: "New order: ORD-1",
    message: "Sophea placed a KHQR order for $50.00.",
    orderCode: "ORD-1",
    orderStatus: "pending_payment",
    paymentMethod: "khqr",
    amountUsd: 50,
    amountKhr: 205000,
    customerName: "Sophea",
    isRead: false,
    readAt: null,
    telegramSentAt: null,
    telegramError: null,
    createdAt: "2026-12-30T12:00:00Z",
    ...overrides,
  };
}

describe("adminAlerts helpers", () => {
  it("deduplicates and sorts alerts newest-first", () => {
    const existing = [
      makeAlert({ id: 1, createdAt: "2026-12-30T12:00:00Z" }),
      makeAlert({ id: 2, createdAt: "2026-12-30T12:05:00Z" }),
    ];
    const incoming = [
      makeAlert({ id: 2, isRead: true, createdAt: "2026-12-30T12:05:00Z" }),
      makeAlert({ id: 3, createdAt: "2026-12-30T12:10:00Z" }),
    ];
    const merged = mergeIncomingAlerts(existing, incoming);
    expect(merged.map((a) => a.id)).toEqual([3, 2, 1]);
    expect(merged.find((a) => a.id === 2)?.isRead).toBe(true);
  });

  it("maps event types to concise labels", () => {
    expect(getAlertEventLabel("order_created")).toBe("New Order");
    expect(getAlertEventLabel("payment_confirmed")).toBe("Payment Confirmed");
  });

  it("formats relative timestamps cleanly", () => {
    const nowMs = Date.parse("2026-12-30T12:05:00Z");
    expect(formatAlertRelativeTime("2026-12-30T12:04:40Z", nowMs)).toBe("Just now");
    expect(formatAlertRelativeTime("2026-12-30T12:02:00Z", nowMs)).toBe("3m ago");
    expect(formatAlertRelativeTime("2026-12-30T10:05:00Z", nowMs)).toBe("2h ago");
    expect(formatAlertRelativeTime(null, nowMs)).toBe("");
  });
});
```

**Step 3: Run test to verify it fails**

Run: `cd apps\web; npm run test -- lib/__tests__/adminAlerts.test.ts`
Expected: FAIL with module not found `../adminAlerts`

**Step 4: Add types, API helpers, and pure utility module**

Append to `apps/web/types/index.ts`:

```typescript
export type AdminAlertEventType = "order_created" | "payment_confirmed";

export type AdminAlert = {
  id: number;
  orderId: number;
  eventType: AdminAlertEventType;
  title: string;
  message: string;
  orderCode: string;
  orderStatus: CanonicalOrderStatus;
  paymentMethod?: PaymentMethod | null;
  amountUsd: number;
  amountKhr: number;
  customerName: string;
  isRead: boolean;
  readAt?: string | null;
  telegramSentAt?: string | null;
  telegramError?: string | null;
  createdAt?: string | null;
};

export type AdminAlertsResponse = {
  alerts: AdminAlert[];
  total: number;
  unreadCount: number;
  telegramConfigured: boolean;
  realtimeEnabled: boolean;
};

export type AdminRealtimeConfig = {
  enabled: boolean;
  supabaseUrl: string | null;
  supabaseKey: string | null;
  channelTopic: string | null;
  eventName: string;
};

export type AdminRealtimeStatus =
  | "connecting"
  | "live"
  | "polling"
  | "error";

export type AdminBroadcastSignal = {
  alertId: number | null;
  eventType: AdminAlertEventType | "order_status_updated";
  orderCode: string;
  status: CanonicalOrderStatus;
  createdAt?: string | null;
};
```

Update `apps/web/lib/api.ts`: import `AdminAlert`, `AdminAlertsResponse`, and `AdminRealtimeConfig` from `@/types`, and append:

```typescript
export async function adminGetAlerts(params?: {
  limit?: number;
  unreadOnly?: boolean;
}): Promise<AdminAlertsResponse> {
  const query = buildQueryString({
    limit: params?.limit ? String(params.limit) : undefined,
    unread_only: params?.unreadOnly ? "true" : undefined,
  });
  return clientFetch<AdminAlertsResponse>(`/api/admin/alerts${query}`);
}

export async function adminGetRealtimeConfig(): Promise<AdminRealtimeConfig> {
  return clientFetch<AdminRealtimeConfig>("/api/admin/alerts/realtime-config");
}

export async function adminMarkAlertRead(
  alertId: number
): Promise<{ alert: AdminAlert; unreadCount: number }> {
  return clientFetch<{ alert: AdminAlert; unreadCount: number }>(
    `/api/admin/alerts/${alertId}/read`,
    { method: "PATCH" }
  );
}

export async function adminMarkAllAlertsRead(): Promise<{
  updated: number;
  unreadCount: number;
}> {
  return clientFetch<{ updated: number; unreadCount: number }>(
    "/api/admin/alerts/read-all",
    { method: "POST" }
  );
}

export async function adminSendTestTelegramAlert(): Promise<{ ok: boolean }> {
  return clientFetch<{ ok: boolean }>("/api/admin/alerts/test-telegram", {
    method: "POST",
  });
}
```

Create `apps/web/lib/adminAlerts.ts`:

```typescript
import type { AdminAlert, AdminAlertEventType } from "@/types";

export function mergeIncomingAlerts(
  existing: AdminAlert[],
  incoming: AdminAlert[],
  maxItems = 50
): AdminAlert[] {
  const byId = new Map<number, AdminAlert>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      if (bTime !== aTime) return bTime - aTime;
      return b.id - a.id;
    })
    .slice(0, maxItems);
}

export function getAlertEventLabel(eventType: AdminAlertEventType): string {
  return eventType === "payment_confirmed" ? "Payment Confirmed" : "New Order";
}

export function formatAlertRelativeTime(
  isoValue?: string | null,
  nowMs: number = Date.now()
): string {
  if (!isoValue) return "";
  const ts = Date.parse(isoValue);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function playAdminAlertChime(): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore autoplay restrictions before first user interaction.
  }
}
```

**Step 5: Run tests to verify they pass**

Run: `cd apps\web; npm run test -- lib/__tests__/adminAlerts.test.ts`
Expected: `3 passed`

**Step 6: Commit**

```powershell
git add apps/web/package.json apps/web/package-lock.json apps/web/types/index.ts apps/web/lib/api.ts apps/web/lib/adminAlerts.ts apps/web/lib/__tests__/adminAlerts.test.ts
git commit -m "feat(web): add supabase client, admin alert types, api helpers, and utils"
```

---

### Task 7: Build `AdminAlertsContext` (Realtime Broadcast + Visibility-Aware Polling Fallback)

**Files:**
- Create: `apps/web/context/AdminAlertsContext.tsx`
- Modify: `apps/web/lib/__tests__/adminAlerts.test.ts`

**Step 1: Write the failing wiring test**

Append to `apps/web/lib/__tests__/adminAlerts.test.ts`:

```typescript
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

describe("AdminAlertsContext wiring", () => {
  it("subscribes to Supabase Broadcast with fallback polling and cleans up", () => {
    const ctx = readWeb("context/AdminAlertsContext.tsx");
    expect(ctx).toContain("createClient");
    expect(ctx).toContain("adminGetRealtimeConfig");
    expect(ctx).toContain("adminGetAlerts");
    expect(ctx).toContain("removeChannel");
    expect(ctx).toContain("visibilityState");
    expect(ctx).toContain("playAdminAlertChime");
    expect(ctx).not.toContain("postgres_changes");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd apps\web; npm run test -- lib/__tests__/adminAlerts.test.ts`
Expected: FAIL with `ENOENT` for `context/AdminAlertsContext.tsx`

**Step 3: Create `apps/web/context/AdminAlertsContext.tsx`**

```typescript
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import {
  adminGetAlerts,
  adminGetRealtimeConfig,
  adminMarkAlertRead,
  adminMarkAllAlertsRead,
} from "@/lib/api";
import { mergeIncomingAlerts, playAdminAlertChime } from "@/lib/adminAlerts";
import type {
  AdminAlert,
  AdminBroadcastSignal,
  AdminRealtimeStatus,
} from "@/types";

const SOUND_STORAGE_KEY = "clothesdev_admin_alert_sound";
const POLL_INTERVAL_MS = 15000;
const TOAST_DURATION_MS = 8000;

interface AdminAlertsContextValue {
  alerts: AdminAlert[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  telegramConfigured: boolean;
  realtimeStatus: AdminRealtimeStatus;
  activeToast: AdminAlert | null;
  soundEnabled: boolean;
  orderEventVersion: number;
  lastEventOrderCode: string | null;
  refreshAlerts: () => Promise<void>;
  markAsRead: (alertId: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  dismissToast: () => void;
  toggleSound: () => void;
}

const AdminAlertsContext = createContext<AdminAlertsContextValue | null>(null);

export function AdminAlertsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [realtimeStatus, setRealtimeStatus] =
    useState<AdminRealtimeStatus>("connecting");
  const [activeToast, setActiveToast] = useState<AdminAlert | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [orderEventVersion, setOrderEventVersion] = useState(0);
  const [lastEventOrderCode, setLastEventOrderCode] = useState<string | null>(
    null
  );

  const seenAlertIdsRef = useRef<Set<number>>(new Set());
  const initializedRef = useRef(false);
  const soundEnabledRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SOUND_STORAGE_KEY) === "true";
      setSoundEnabled(saved);
      soundEnabledRef.current = saved;
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
  }, []);

  const showToast = useCallback((alert: AdminAlert) => {
    setActiveToast(alert);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setActiveToast(null);
    }, TOAST_DURATION_MS);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setActiveToast(null);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEnabledRef.current = next;
      try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors.
      }
      if (next) {
        playAdminAlertChime();
      }
      return next;
    });
  }, []);

  const fetchAndSyncAlerts = useCallback(
    async ({ notifyNew }: { notifyNew: boolean }) => {
      try {
        const data = await adminGetAlerts({ limit: 30 });
        setError(null);
        setTelegramConfigured(data.telegramConfigured);
        setUnreadCount(data.unreadCount);

        const incoming = data.alerts || [];
        let newestUnseen: AdminAlert | null = null;
        if (initializedRef.current && notifyNew) {
          for (const item of incoming) {
            if (!seenAlertIdsRef.current.has(item.id) && !item.isRead) {
              newestUnseen = item;
              break;
            }
          }
        }
        for (const item of incoming) {
          seenAlertIdsRef.current.add(item.id);
        }
        initializedRef.current = true;

        setAlerts((prev) => mergeIncomingAlerts(prev, incoming, 50));

        if (newestUnseen) {
          showToast(newestUnseen);
          setLastEventOrderCode(newestUnseen.orderCode);
          setOrderEventVersion((v) => v + 1);
          if (soundEnabledRef.current) {
            playAdminAlertChime();
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load admin alerts."
        );
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  const refreshAlerts = useCallback(async () => {
    await fetchAndSyncAlerts({ notifyNew: false });
  }, [fetchAndSyncAlerts]);

  const markAsRead = useCallback(async (alertId: number) => {
    const result = await adminMarkAlertRead(alertId);
    setAlerts((prev) =>
      prev.map((item) => (item.id === alertId ? result.alert : item))
    );
    setUnreadCount(result.unreadCount);
  }, []);

  const markAllAsRead = useCallback(async () => {
    const result = await adminMarkAllAlertsRead();
    const nowIso = new Date().toISOString();
    setAlerts((prev) =>
      prev.map((item) =>
        item.isRead ? item : { ...item, isRead: true, readAt: nowIso }
      )
    );
    setUnreadCount(result.unreadCount);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let channel: RealtimeChannel | null = null;
    let supabaseClient: ReturnType<typeof createClient> | null = null;

    const startPollingFallback = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        void fetchAndSyncAlerts({ notifyNew: true });
      }, POLL_INTERVAL_MS);
    };

    const stopPollingFallback = () => {
      if (!pollTimer) return;
      clearInterval(pollTimer);
      pollTimer = null;
    };

    const boot = async () => {
      await fetchAndSyncAlerts({ notifyNew: false });
      if (cancelled) return;

      try {
        const cfg = await adminGetRealtimeConfig();
        if (cancelled) return;

        if (!cfg.enabled || !cfg.supabaseUrl || !cfg.supabaseKey || !cfg.channelTopic) {
          setRealtimeStatus("polling");
          startPollingFallback();
          return;
        }

        supabaseClient = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });

        channel = supabaseClient
          .channel(cfg.channelTopic)
          .on("broadcast", { event: cfg.eventName }, (raw) => {
            const signal = (raw?.payload || {}) as Partial<AdminBroadcastSignal>;
            if (signal.orderCode) {
              setLastEventOrderCode(signal.orderCode);
              setOrderEventVersion((v) => v + 1);
            }
            if (
              signal.eventType === "order_created" ||
              signal.eventType === "payment_confirmed"
            ) {
              void fetchAndSyncAlerts({ notifyNew: true });
            }
          })
          .subscribe((status) => {
            if (cancelled) return;
            if (status === "SUBSCRIBED") {
              setRealtimeStatus("live");
              stopPollingFallback();
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              setRealtimeStatus("polling");
              startPollingFallback();
            }
          });
      } catch {
        if (cancelled) return;
        setRealtimeStatus("polling");
        startPollingFallback();
      }
    };

    void boot();

    return () => {
      cancelled = true;
      stopPollingFallback();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (supabaseClient && channel) {
        void supabaseClient.removeChannel(channel);
      }
    };
  }, [fetchAndSyncAlerts]);

  return (
    <AdminAlertsContext.Provider
      value={{
        alerts,
        unreadCount,
        loading,
        error,
        telegramConfigured,
        realtimeStatus,
        activeToast,
        soundEnabled,
        orderEventVersion,
        lastEventOrderCode,
        refreshAlerts,
        markAsRead,
        markAllAsRead,
        dismissToast,
        toggleSound,
      }}
    >
      {children}
    </AdminAlertsContext.Provider>
  );
}

export function useAdminAlerts(): AdminAlertsContextValue {
  const ctx = useContext(AdminAlertsContext);
  if (!ctx) {
    throw new Error("useAdminAlerts must be used inside AdminAlertsProvider.");
  }
  return ctx;
}
```

**Step 4: Run tests to verify they pass**

Run: `cd apps\web; npm run test -- lib/__tests__/adminAlerts.test.ts`
Expected: `4 passed`

**Step 5: Commit**

```powershell
git add apps/web/context/AdminAlertsContext.tsx apps/web/lib/__tests__/adminAlerts.test.ts
git commit -m "feat(web): add admin alerts context with supabase realtime and polling fallback"
```

---

### Task 8: Build Admin Alerts Panel, Live Toast UI & Wire Into `AdminGuard` and `/admin/orders`

**Files:**
- Create: `apps/web/components/admin/AdminAlertsPanel.tsx`
- Create: `apps/web/components/admin/AdminAlertToast.tsx`
- Modify: `apps/web/components/admin/AdminGuard.tsx`
- Modify: `apps/web/app/admin/orders/page.tsx`
- Modify: `apps/web/app/admin/orders/[id]/page.tsx`
- Modify: `apps/web/lib/__tests__/adminAlerts.test.ts`

**Step 1: Write the failing wiring test**

Append to `apps/web/lib/__tests__/adminAlerts.test.ts`:

```typescript
describe("admin alerts UI wiring", () => {
  it("wires provider, alerts panel, toast, and live order refresh without em dashes", () => {
    const guard = readWeb("components/admin/AdminGuard.tsx");
    const panel = readWeb("components/admin/AdminAlertsPanel.tsx");
    const toast = readWeb("components/admin/AdminAlertToast.tsx");
    const ordersPage = readWeb("app/admin/orders/page.tsx");
    const orderDetailPage = readWeb("app/admin/orders/[id]/page.tsx");

    expect(guard).toContain("AdminAlertsProvider");
    expect(guard).toContain("AdminAlertsPanel");
    expect(guard).toContain("AdminAlertToast");
    expect(panel).toContain("Escape");
    expect(panel).toContain("adminSendTestTelegramAlert");
    expect(panel).toContain("markAllAsRead");
    expect(toast).toContain("/admin/orders/");
    expect(ordersPage).toContain("useAdminAlerts");
    expect(ordersPage).toContain("orderEventVersion");
    expect(orderDetailPage).toContain("useAdminAlerts");
    expect(orderDetailPage).toContain("lastEventOrderCode");

    for (const src of [panel, toast]) {
      expect(src).not.toContain("\u2014");
    }
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd apps\web; npm run test -- lib/__tests__/adminAlerts.test.ts`
Expected: FAIL because `AdminAlertsPanel.tsx` does not exist yet.

**Step 3: Create `AdminAlertsPanel.tsx` and `AdminAlertToast.tsx`**

Create `apps/web/components/admin/AdminAlertsPanel.tsx`:

```typescript
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import {
  formatAlertRelativeTime,
  getAlertEventLabel,
} from "@/lib/adminAlerts";
import { ApiError, adminSendTestTelegramAlert } from "@/lib/api";

const CONNECTION_LABELS = {
  connecting: "Connecting",
  live: "Live",
  polling: "Auto-refresh",
  error: "Offline",
} as const;

export default function AdminAlertsPanel() {
  const {
    alerts,
    unreadCount,
    loading,
    error,
    telegramConfigured,
    realtimeStatus,
    soundEnabled,
    refreshAlerts,
    markAsRead,
    markAllAsRead,
    toggleSound,
  } = useAdminAlerts();

  const [open, setOpen] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [telegramFeedback, setTelegramFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const onClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    setTelegramFeedback(null);
    try {
      await adminSendTestTelegramAlert();
      setTelegramFeedback({
        kind: "ok",
        text: "Test message sent to Telegram.",
      });
    } catch (err) {
      setTelegramFeedback({
        kind: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Failed to send Telegram test alert.",
      });
    } finally {
      setTestingTelegram(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) {
              void refreshAlerts();
            }
            return next;
          });
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Order alerts (${unreadCount} unread)`
            : "Order alerts"
        }
        className="inline-flex min-h-[36px] items-center gap-2 border border-paper/30 px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-paper transition-colors hover:bg-paper hover:text-ink cursor-pointer whitespace-nowrap"
      >
        <span>Alerts</span>
        {unreadCount > 0 && (
          <span className="bg-terracotta px-1.5 py-0.5 text-[10px] font-mono font-semibold text-paper tabular-nums leading-none">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Order Alerts"
          className="fixed right-3 left-3 top-16 z-50 border-2 border-ink bg-paper text-ink shadow-md sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-4 py-3">
            <div>
              <p className="type-label text-xs tracking-wider text-ink">
                Order Alerts
              </p>
              <p className="mt-0.5 text-[11px] font-mono text-ink-soft">
                Status: {CONNECTION_LABELS[realtimeStatus]}
                {telegramConfigured ? " | Telegram active" : " | Telegram off"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllAsRead()}
                  className="min-h-[36px] px-2 text-[11px] font-mono uppercase tracking-wider text-ink underline underline-offset-4 hover:text-terracotta cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close alerts panel"
                className="min-h-[36px] min-w-[36px] border border-border-strong bg-paper text-xs font-mono text-ink hover:border-ink cursor-pointer"
              >
                X
              </button>
            </div>
          </div>

          <div className="max-h-[360px] overflow-y-auto divide-y divide-border">
            {loading ? (
              <p className="px-4 py-8 text-center text-xs font-mono text-ink-soft">
                Loading recent alerts...
              </p>
            ) : error ? (
              <div className="px-4 py-6 text-center">
                <p className="text-xs font-mono text-error">{error}</p>
                <button
                  type="button"
                  onClick={() => void refreshAlerts()}
                  className="mt-3 min-h-[36px] border border-border-strong px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-ink hover:border-ink cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : alerts.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink">No alerts yet</p>
                <p className="mt-1 text-xs font-mono text-ink-soft">
                  New orders and confirmed KHQR payments will appear here.
                </p>
              </div>
            ) : (
              alerts.map((alert) => (
                <Link
                  key={alert.id}
                  href={`/admin/orders/${encodeURIComponent(alert.orderCode)}`}
                  onClick={() => {
                    if (!alert.isRead) {
                      void markAsRead(alert.id);
                    }
                    setOpen(false);
                  }}
                  className={`block px-4 py-3 transition-colors hover:bg-canvas ${
                    alert.isRead ? "bg-paper" : "bg-terracotta/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider font-semibold ${
                        alert.eventType === "payment_confirmed"
                          ? "border-sage/40 bg-sage/10 text-sage"
                          : "border-terracotta/40 bg-terracotta/10 text-terracotta"
                      }`}
                    >
                      {getAlertEventLabel(alert.eventType)}
                    </span>
                    <span className="text-[11px] font-mono text-ink-soft tabular-nums">
                      {formatAlertRelativeTime(alert.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-xs font-semibold text-ink">
                    {alert.orderCode}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-soft leading-relaxed">
                    {alert.message}
                  </p>
                </Link>
              ))
            )}
          </div>

          <div className="border-t border-border bg-surface px-4 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSound}
                className="min-h-[36px] border border-border-strong bg-paper px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-ink hover:border-ink cursor-pointer"
              >
                Sound: {soundEnabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={() => void handleTestTelegram()}
                disabled={testingTelegram || !telegramConfigured}
                className="min-h-[36px] bg-ink px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-paper transition-colors hover:bg-terracotta disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {testingTelegram ? "Sending..." : "Test Telegram"}
              </button>
            </div>
            {telegramFeedback && (
              <p
                role="status"
                className={`text-[11px] font-mono ${
                  telegramFeedback.kind === "ok" ? "text-sage" : "text-error"
                }`}
              >
                {telegramFeedback.text}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

Create `apps/web/components/admin/AdminAlertToast.tsx`:

```typescript
"use client";

import Link from "next/link";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import { getAlertEventLabel } from "@/lib/adminAlerts";

export default function AdminAlertToast() {
  const { activeToast, markAsRead, dismissToast } = useAdminAlerts();

  if (!activeToast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 z-50 border-2 border-ink bg-paper p-4 text-ink shadow-md sm:left-auto sm:w-[360px]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className={`inline-block border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider font-semibold ${
              activeToast.eventType === "payment_confirmed"
                ? "border-sage/40 bg-sage/10 text-sage"
                : "border-terracotta/40 bg-terracotta/10 text-terracotta"
            }`}
          >
            {getAlertEventLabel(activeToast.eventType)}
          </span>
          <p className="mt-1.5 font-mono text-xs font-semibold text-ink">
            {activeToast.orderCode}
          </p>
          <p className="mt-1 text-xs text-ink-soft leading-relaxed">
            {activeToast.message}
          </p>
        </div>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss order alert"
          className="min-h-[36px] min-w-[36px] shrink-0 border border-border-strong text-xs font-mono text-ink hover:border-ink cursor-pointer"
        >
          X
        </button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Link
          href={`/admin/orders/${encodeURIComponent(activeToast.orderCode)}`}
          onClick={() => {
            if (!activeToast.isRead) {
              void markAsRead(activeToast.id);
            }
            dismissToast();
          }}
          className="inline-flex min-h-[36px] items-center bg-ink px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-paper transition-colors hover:bg-terracotta"
        >
          View Order
        </Link>
      </div>
    </div>
  );
}
```

**Step 4: Wire into `AdminGuard.tsx`, `app/admin/orders/page.tsx`, and `app/admin/orders/[id]/page.tsx`**

In `apps/web/components/admin/AdminGuard.tsx`:
- Import `AdminAlertsProvider` from `@/context/AdminAlertsContext`, `AdminAlertsPanel` from `@/components/admin/AdminAlertsPanel`, and `AdminAlertToast` from `@/components/admin/AdminAlertToast`.
- Wrap the authenticated return JSX (`<div className="min-h-[calc(100vh-8rem)] bg-canvas">...</div>`) with `<AdminAlertsProvider>...</AdminAlertsProvider>`.
- Render `<AdminAlertsPanel />` inside the top-right action bar right before `View Storefront`.
- Render `<AdminAlertToast />` right after the page container `</div>` inside `<AdminAlertsProvider>`.

In `apps/web/app/admin/orders/page.tsx`:
- Import `useAdminAlerts` from `@/context/AdminAlertsContext`.
- Destructure `const { orderEventVersion } = useAdminAlerts();`.
- Change `loadOrders` to accept `{ silent = false }`: when `silent` is `true`, do not call `setLoading(true)` so live updates refresh the table smoothly without flashing.
- Add an effect that silently reloads when `orderEventVersion` increments:
  ```typescript
  useEffect(() => {
    if (orderEventVersion === 0) return;
    void loadOrders({ silent: true });
  }, [orderEventVersion, loadOrders]);
  ```

In `apps/web/app/admin/orders/[id]/page.tsx`:
- Import `useAdminAlerts` from `@/context/AdminAlertsContext`.
- Destructure `const { orderEventVersion, lastEventOrderCode } = useAdminAlerts();`.
- Add an effect that re-fetches `adminGetOrder(orderCode)` silently when `orderEventVersion > 0 && lastEventOrderCode === orderCode`:
  ```typescript
  useEffect(() => {
    if (!orderCode || orderEventVersion === 0 || lastEventOrderCode !== orderCode) {
      return;
    }
    let cancelled = false;
    adminGetOrder(orderCode)
      .then((data) => {
        if (cancelled) return;
        setOrder(data);
        const current = (data.status || "pending_payment") as CanonicalOrderStatus;
        setSelectedStatus(
          CANONICAL_STATUSES.some((s) => s.value === current)
            ? current
            : "pending_payment"
        );
      })
      .catch(() => {
        // Keep the current order view visible if a background refresh fails.
      });
    return () => {
      cancelled = true;
    };
  }, [orderCode, orderEventVersion, lastEventOrderCode]);
  ```

**Step 5: Run Vitest to verify**

Run: `cd apps\web; npm run test -- lib/__tests__/adminAlerts.test.ts`
Expected: `5 passed`

**Step 6: Commit**

```powershell
git add apps/web/components/admin/AdminAlertsPanel.tsx apps/web/components/admin/AdminAlertToast.tsx apps/web/components/admin/AdminGuard.tsx apps/web/app/admin/orders/page.tsx apps/web/app/admin/orders/[id]/page.tsx apps/web/lib/__tests__/adminAlerts.test.ts
git commit -m "feat(admin): add live alerts panel, toast, and auto-refreshing orders"
```

---

### Task 9: Documentation, Supabase/Telegram Setup Runbook & End-to-End Verification

**Files:**
- Modify: `docs/DATABASE_ERD.md`
- Modify: `README.md`

**Step 1: Update `docs/DATABASE_ERD.md`**

- Update the table count from 9 to 10 (noting `admin_alerts`).
- Add the `admin_alerts` entity block and `orders ||--o{ admin_alerts : "generates"` relationship to the Mermaid ERD.
- Add `admin_alerts` to the Referential Integrity table (`ON DELETE CASCADE`, unique `dedupe_key`, check constraints on `event_type`, `amount_usd`, `amount_khr`, and PostgreSQL RLS enabled with zero `anon`/`authenticated` policies).
- Append revisions `e1c3f69ca866`, `c7b9e41a2d08`, and `9f4a2e71b3c1` to Migration History.

**Step 2: Update `README.md`**

Document the new backend environment variables in `apps/api/.env` (and Vercel project env vars):

| Variable | Purpose |
| :--- | :--- |
| `APP_PUBLIC_URL` | Public storefront origin used for `/admin/orders/<code>` links in Telegram alerts |
| `TELEGRAM_BOT_TOKEN` | Bot token from `@BotFather` |
| `TELEGRAM_ADMIN_CHAT_IDS` | Comma-separated Telegram chat or group IDs receiving order alerts |
| `SUPABASE_URL` | Supabase project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (`sb_publishable_...`) served to authenticated admins |
| `SUPABASE_SECRET_KEY` | Supabase secret key (`sb_secret_...`) kept server-side for REST Broadcast |
| `SUPABASE_ADMIN_ALERTS_TOPIC` | Optional topic override (defaults to HMAC-SHA256 derived from `SECRET_KEY`) |

Add a short setup runbook:
1. Message `@BotFather`, run `/newbot`, and copy `TELEGRAM_BOT_TOKEN`.
2. Send a message to your bot (or add it to a private admin group), call `https://api.telegram.org/bot<TOKEN>/getUpdates`, and copy the numeric `chat.id` into `TELEGRAM_ADMIN_CHAT_IDS`.
3. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` from the Supabase Connect / API Keys dialog.
4. Apply migration `9f4a2e71b3c1` to Supabase PostgreSQL via `apps\api\.venv\Scripts\flask.exe --app wsgi db upgrade` (or inspect with `flask --app wsgi db heads`).

**Step 3: Run full automated verification suite**

Run each command and verify zero errors:

1. Backend tests:
   ```powershell
   cd apps\api; .\.venv\Scripts\pytest.exe -v
   ```
2. Alembic migration check:
   ```powershell
   cd apps\api; .\.venv\Scripts\flask.exe --app wsgi db upgrade; .\.venv\Scripts\flask.exe --app wsgi db heads
   ```
3. Frontend tests:
   ```powershell
   cd apps\web; npm run test
   ```
4. TypeScript check:
   ```powershell
   cd apps\web; .\node_modules\.bin\tsc.cmd --noEmit
   ```
5. ESLint:
   ```powershell
   cd apps\web; npm run lint
   ```
6. Production build:
   ```powershell
   cd apps\web; npm run build
   ```

**Step 4: Manual E2E verification checklist (local + Vercel/Supabase)**

1. Sign in at `/admin/login`, open the `Alerts` panel in the top bar, confirm status shows `Live` (when Supabase keys are set) or `Auto-refresh` (when unset locally).
2. Click `Test Telegram` and verify the test message arrives in the configured admin Telegram chat.
3. Open `/admin/orders` in browser tab 1 and place a KHQR order in browser tab 2:
   - Telegram receives an HTML-formatted `New Order` message with escaped customer details and an admin link.
   - Tab 1 receives a live toast and the new order row appears automatically without refreshing.
   - `Alerts` badge increments by 1.
4. Confirm KHQR demo payment in tab 2:
   - Telegram receives `Payment Confirmed` once.
   - Repeating the confirm endpoint does not create a duplicate `admin_alerts` row or send a second Telegram message.
5. Verify Supabase RLS blocks public reads:
   - `GET https://<ref>.supabase.co/rest/v1/admin_alerts` with header `apikey: <sb_publishable_...>` returns `[]` (or permission denied) with zero leaked order data.
6. Verify keyboard and mobile usability:
   - `Escape` closes the `Alerts` dialog, zero horizontal overflow on 375px width, and zero console errors.

**Step 5: Commit docs**

```powershell
git add docs/DATABASE_ERD.md README.md
git commit -m "docs(repo): document admin_alerts schema and telegram realtime setup"
```

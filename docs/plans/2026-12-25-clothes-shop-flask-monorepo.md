# Clothes™ Shop Full-Stack Monorepo (Next.js SSR + Flask + PostgreSQL + KHQR) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Refactor the existing `Clothes™` Next.js 16 frontend into a full-stack monorepo (`apps/web` + `apps/api`) backed by Flask and PostgreSQL, delivering true Server-Side Rendering (SSR) for public pages, Facebook/Telegram product sharing, Hybrid Bakong KHQR checkout with atomic database persistence, and a login-protected Admin portal for product inventory CRUD and order history management.

**Architecture:** The repository is organized as a polyglot monorepo with `apps/web` (Next.js 16.4.2 App Router, React 19, TypeScript, Tailwind CSS v4) and `apps/api` (Flask application factory, SQLAlchemy 2, Flask-Migrate, PostgreSQL via `psycopg` v3). Public routes (`/`, `/catalog`, `/products/[id]`, `/invoice/[orderId]`) run as dynamic SSR (`export const dynamic = "force-dynamic"`) fetching live Flask REST endpoints server-to-server via `API_INTERNAL_URL` (`cache: "no-store"`), while browser requests (checkout, KHQR verification, admin CRUD) go through Next.js `/api/*` rewrites to keep HttpOnly admin session cookies same-origin with zero CORS issues.

**Tech Stack:** Next.js 16.4.2, React 19.3.0, TypeScript 5, Tailwind CSS v4, `qrcode.react`, Python 3.14 (`py` launcher on Windows), Flask 3.1, Flask-SQLAlchemy, Flask-Migrate, `psycopg[binary]` v3, PostgreSQL 16/18 (Docker or local), `pytest`.

---

## Pre-Implementation Checklist & Environment Notes

1. **Windows Python Launcher:** On this machine, `python` resolves to the Microsoft Store stub; always use `py` (Python 3.14.5) to create the virtual environment, then invoke `apps/api/.venv/Scripts/python.exe` and `apps/api/.venv/Scripts/pytest.exe` directly.
2. **PostgreSQL Driver for Python 3.14:** Use `psycopg[binary]>=3.2.0` with SQLAlchemy scheme `postgresql+psycopg://` (avoid `psycopg2-binary`, which lacks Python 3.14 Windows wheels). Both local PostgreSQL 18 (`psql.exe`) and Docker Desktop (`docker.exe`) are available on this machine.
3. **Next.js 16 Rule (`AGENTS.md`):** After running `npm install` in `apps/web`, inspect `apps/web/node_modules/next/dist/docs/` for Next.js 16 conventions (`rewrites`, `dynamic`, `generateMetadata`, async `params`, `images`) before editing Next.js routes.
4. **Unified Pricing Rule (Fixes Existing Mismatch):**
   - Current repo has conflicting totals (`CartContext`: 10% tax; `OrderSummary`: 8% tax + $15 shipping / $100 free; `checkout`: 0% tax + $1.00–$2.50 shipping / $30 free).
   - **Single Source of Truth** (implemented identically in `apps/api/app/services/pricing.py` and `apps/web/lib/pricing.ts`):
     - Tax: `0%` (Cambodia retail VAT included in listed prices).
     - Shipping: `phnom_penh_express` = `$0` if subtotal >= `$30` else `$1.50`; `phnom_penh_standard` = `$0` if subtotal >= `$30` else `$1.00`; `provincial` = `$2.50`.
     - KHR conversion: `1 USD = 4,100 KHR`.
     - Flask **always** recalculates subtotal, shipping, and total server-side from database prices.
5. **Delete Safety:** `order_items.product_id` uses `ON DELETE SET NULL` alongside snapshotted `product_name`, `unit_price`, and `product_thumbnail` columns so deleting a product in Admin never fails with FK errors or corrupts Order History.

---

## Target Monorepo Layout

```text
EC-project/
├── package.json                       # Root workspace orchestration scripts
├── docker-compose.yml                 # PostgreSQL 16 service (optional if using local PG 18)
├── .env.example                       # Root env documentation
├── .gitignore
├── docs/
│   └── plans/
│       └── 2026-12-25-clothes-shop-flask-monorepo.md
├── apps/
│   ├── web/                           # Next.js 16 SSR storefront + /admin portal
│   │   ├── app/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx               # SSR Home (ClothingRack + Product Grid w/ Desc, View Details, Add to Cart)
│   │   │   ├── catalog/page.tsx       # SSR Catalog
│   │   │   ├── products/[id]/page.tsx # SSR Detail + generateMetadata OG tags + Facebook/Telegram Share
│   │   │   ├── cart/page.tsx          # Cart page (unified totals, live stock, qty/remove)
│   │   │   ├── checkout/page.tsx      # Guest form (Name, Email*, Phone, Address) + Hybrid KHQR + DB submit
│   │   │   ├── invoice/[orderId]/page.tsx # SSR Order Confirmation + printable/downloadable HTML invoice
│   │   │   ├── login/page.tsx         # Existing customer demo login
│   │   │   └── admin/
│   │   │       ├── layout.tsx         # Protected Admin shell + sidebar nav
│   │   │       ├── login/page.tsx     # Admin login page
│   │   │       ├── products/
│   │   │       │   ├── page.tsx       # Admin Product Table (ID, Name, Price, Stock, Status, Actions)
│   │   │       │   ├── new/page.tsx   # Create Product Form
│   │   │       │   └── [id]/edit/page.tsx # Edit Product Form
│   │   │       └── orders/
│   │   │           ├── page.tsx       # Admin Order History Table
│   │   │           └── [id]/page.tsx  # Admin Order Detail View
│   │   ├── components/
│   │   │   ├── QuickAddButton.tsx
│   │   │   ├── ShareButtons.tsx
│   │   │   ├── KhqrPaymentPanel.tsx
│   │   │   ├── admin/
│   │   │   │   ├── AdminGuard.tsx
│   │   │   │   ├── AdminProductForm.tsx
│   │   │   │   └── AdminProductTable.tsx
│   │   │   └── ...existing components
│   │   ├── lib/
│   │   │   ├── api.ts
│   │   │   ├── pricing.ts
│   │   │   └── ...existing utilities
│   │   ├── next.config.ts
│   │   └── package.json
│   └── api/                           # Flask + SQLAlchemy + PostgreSQL REST API
│       ├── requirements.txt
│       ├── .env.example
│       ├── wsgi.py
│       ├── app/
│       │   ├── __init__.py
│       │   ├── config.py
│       │   ├── extensions.py
│       │   ├── seed_data.json
│       │   ├── seed.py
│       │   ├── models/
│       │   │   ├── __init__.py
│       │   │   ├── admin.py
│       │   │   ├── product.py
│       │   │   └── order.py
│       │   ├── services/
│       │   │   ├── __init__.py
│       │   │   ├── pricing.py
│       │   │   ├── khqr.py
│       │   │   └── orders.py
│       │   └── routes/
│       │       ├── __init__.py
│       │       ├── health.py
│       │       ├── products.py
│       │       ├── orders.py
│       │       ├── admin_auth.py
│       │       ├── admin_products.py
│       │       └── admin_orders.py
│       ├── migrations/
│       └── tests/
```

---

## REST API Contract Summary

| Method & Path | Auth | Purpose |
| :--- | :---: | :--- |
| `GET /api/health` | Public | Health check + DB ping (`{"status":"ok","database":"connected"}`) |
| `GET /api/products` | Public | List `status="active"` products (query: `q`, `audience`, `dept`, `subcategory`, `sort`) |
| `GET /api/products/<int:id>` | Public | Single active product detail (`404` if missing or inactive) |
| `GET /api/capsules` | Public | Curated lookbook capsules (`core`, `outerwear`, `knitwear`, `denim`) with active DB products |
| `POST /api/orders` | Public | Validate guest info + cart items, lock & decrement stock, compute totals, persist order & items, return order + KHQR payload |
| `GET /api/orders/<order_code>` | Public | Fetch order confirmation summary & line items by `order_code` (e.g. `ORD-...`) |
| `POST /api/orders/<order_code>/khqr/verify` | Public | Check Bakong Open API (`check_transaction_by_md5`) when `BAKONG_API_TOKEN` is set; returns payment status |
| `POST /api/orders/<order_code>/khqr/confirm-demo` | Public | Demo fallback when `KHQR_ALLOW_DEMO_CONFIRM=true`; marks KHQR order `paid` & `confirmed` |
| `POST /api/admin/login` | Public | Verify admin email/password, set HttpOnly Flask session cookie |
| `POST /api/admin/logout` | Admin | Clear Flask session cookie |
| `GET /api/admin/me` | Admin | Return authenticated admin profile (`401` if not logged in) |
| `GET /api/admin/products` | Admin | List ALL products (`active` + `inactive`) ordered by newest/ID |
| `POST /api/admin/products` | Admin | Create product (`name`/`title`, `description`, `price`, `stock`, `image_url`, `status`, optional metadata) |
| `GET /api/admin/products/<int:id>` | Admin | Fetch single product (active or inactive) for Edit Form |
| `PUT /api/admin/products/<int:id>` | Admin | Update product fields |
| `DELETE /api/admin/products/<int:id>` | Admin | Delete product (order items keep snapshotted name/price with `product_id = NULL`) |
| `GET /api/admin/orders` | Admin | List all orders newest-first (Order ID, Customer Name, Phone, Total, Payment Status, Status, Date) |
| `GET /api/admin/orders/<order_code>` | Admin | Full order detail with items, quantities, unit price, subtotal, shipping fee, shipping address |
| `PATCH /api/admin/orders/<order_code>/status` | Admin | Update fulfillment status (`confirmed`, `processing`, `out_for_delivery`, `delivered`, `cancelled`) |

---

## Phase 1: Monorepo Restructure & Database Foundation

### Task 1: Restructure Repository into `apps/web` + `apps/api` Monorepo

**Files:**
- Move (via `git mv`): `app/`, `components/`, `context/`, `data/`, `lib/`, `public/`, `types/`, `AGENTS.md`, `eslint.config.mjs`, `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`, `package.json`, `package-lock.json` -> `apps/web/`
- Create: `package.json` (root orchestrator)
- Create: `docker-compose.yml`
- Create: `.env.example`
- Modify: `.gitignore`

**Step 1: Move existing Next.js project into `apps/web/` preserving git history**

Run in PowerShell from `d:\Sv23\Ec-Final\EC-project`:
```powershell
New-Item -ItemType Directory -Force -Path apps\web, apps\api | Out-Null
$items = @('app','components','context','data','lib','public','types','AGENTS.md','eslint.config.mjs','next.config.ts','postcss.config.mjs','tsconfig.json','package.json','package-lock.json')
foreach ($item in $items) { git mv $item "apps/web/$item" }
```
Expected: All 14 items cleanly staged as renames under `apps/web/`.

**Step 2: Create root `package.json` to orchestrate monorepo scripts**

Create `package.json`:
```json
{
  "name": "clothes-shop-monorepo",
  "private": true,
  "workspaces": ["apps/web"],
  "scripts": {
    "install:web": "npm --prefix apps/web install",
    "dev:web": "npm --prefix apps/web run dev",
    "dev:api": "apps\\api\\.venv\\Scripts\\python.exe apps\\api\\wsgi.py",
    "dev": "concurrently -n API,WEB -c cyan,green \"npm run dev:api\" \"npm run dev:web\"",
    "build:web": "npm --prefix apps/web run build",
    "lint:web": "npm --prefix apps/web run lint",
    "test:api": "apps\\api\\.venv\\Scripts\\pytest.exe apps\\api\\tests -v",
    "db:up": "docker compose up -d db",
    "db:down": "docker compose down"
  },
  "devDependencies": {
    "concurrently": "^9.1.2"
  }
}
```

**Step 3: Create `docker-compose.yml` for one-command PostgreSQL**

Create `docker-compose.yml`:
```yaml
services:
  db:
    image: postgres:16-alpine
    container_name: clothes-shop-db
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: clothes_shop
    ports:
      - "5432:5432"
    volumes:
      - clothes_shop_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d clothes_shop"]
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  clothes_shop_pgdata:
```

**Step 4: Create `.env.example` and update `.gitignore`**

Create `.env.example`:
```dotenv
# Backend (apps/api/.env)
FLASK_ENV=development
SECRET_KEY=change-me-in-production-clothes-shop
DATABASE_URL=postgresql+psycopg://postgres:postgres@127.0.0.1:5432/clothes_shop
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000

# Admin Seed Credentials
ADMIN_EMAIL=admin@clothes-shop.com
ADMIN_PASSWORD=Admin123!
ADMIN_NAME=Clothes Shop Admin

# Hybrid Bakong KHQR
BAKONG_ACCOUNT_ID=clothes_shop@aclb
BAKONG_MERCHANT_NAME=Clothes Shop
BAKONG_MERCHANT_CITY=Phnom Penh
BAKONG_API_BASE_URL=https://api-bakong.nbc.gov.kh
BAKONG_API_TOKEN=
KHQR_ALLOW_DEMO_CONFIRM=true

# Frontend (apps/web/.env.local)
API_INTERNAL_URL=http://127.0.0.1:5000
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Update `.gitignore` to include Python & monorepo build artifacts:
```gitignore
# dependencies
node_modules/
apps/web/node_modules/
apps/api/.venv/
apps/api/__pycache__/
**/__pycache__/
*.py[cod]
.pytest_cache/

# next.js
apps/web/.next/
apps/web/out/
apps/web/build/
apps/web/next-env.d.ts
*.tsbuildinfo

# env files
.env
.env.local
apps/api/.env
apps/web/.env.local

.agents/
```

**Step 5: Install Node dependencies and verify Next.js baseline still builds**

Run:
```powershell
npm install
npm --prefix apps/web install
npm run build:web
```
Expected: `apps/web` compiles cleanly with zero TypeScript or Next.js build errors.

**Step 6: Commit**
```powershell
git add -A
git commit -m "chore: restructure repository into apps/web and apps/api monorepo"
```

---

### Task 2: Scaffold Flask Application Factory, PostgreSQL Config & Health Check (TDD)

**Files:**
- Create: `apps/api/requirements.txt`
- Create: `apps/api/.env.example`
- Create: `apps/api/app/__init__.py`
- Create: `apps/api/app/config.py`
- Create: `apps/api/app/extensions.py`
- Create: `apps/api/app/routes/__init__.py`
- Create: `apps/api/app/routes/health.py`
- Create: `apps/api/wsgi.py`
- Create: `apps/api/tests/conftest.py`
- Create: `apps/api/tests/test_health.py`

**Step 1: Create `apps/api/requirements.txt` and Python 3.14 virtualenv**

Create `apps/api/requirements.txt`:
```text
Flask>=3.1.0
Flask-SQLAlchemy>=3.1.1
Flask-Migrate>=4.1.0
Flask-CORS>=5.0.0
SQLAlchemy>=2.0.36
psycopg[binary]>=3.2.4
python-dotenv>=1.0.1
requests>=2.32.3
pytest>=8.3.4
```

Run:
```powershell
py -m venv apps\api\.venv
apps\api\.venv\Scripts\python.exe -m pip install --upgrade pip
apps\api\.venv\Scripts\python.exe -m pip install -r apps\api\requirements.txt
```
Expected: All packages install cleanly on Python 3.14 without C build errors.

**Step 2: Write failing health test**

Create `apps/api/tests/conftest.py`:
```python
import os
import pytest
from app import create_app
from app.extensions import db as _db


@pytest.fixture()
def app():
    test_db_url = os.getenv("TEST_DATABASE_URL", "sqlite:///:memory:")
    application = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "test-secret",
            "SQLALCHEMY_DATABASE_URI": test_db_url,
            "KHQR_ALLOW_DEMO_CONFIRM": True,
            "BAKONG_ACCOUNT_ID": "clothes_shop@aclb",
            "BAKONG_MERCHANT_NAME": "Clothes Shop",
            "BAKONG_MERCHANT_CITY": "Phnom Penh",
            "BAKONG_API_TOKEN": "",
        }
    )
    with application.app_context():
        _db.create_all()
        yield application
        _db.session.remove()
        _db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()
```

Create `apps/api/tests/test_health.py`:
```python
def test_health_endpoint_returns_ok(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"
```

**Step 3: Run pytest to verify test fails**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_health.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'app'`).

**Step 4: Implement Flask app factory, config, extensions, health route, and `wsgi.py`**

Create `apps/api/app/extensions.py`:
```python
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
migrate = Migrate()
```

Create `apps/api/app/config.py`:
```python
import os
from datetime import timedelta


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/clothes_shop",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = os.getenv("FLASK_ENV") == "production"
    PERMANENT_SESSION_LIFETIME = timedelta(hours=12)

    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
        if origin.strip()
    ]

    BAKONG_ACCOUNT_ID = os.getenv("BAKONG_ACCOUNT_ID", "clothes_shop@aclb")
    BAKONG_MERCHANT_NAME = os.getenv("BAKONG_MERCHANT_NAME", "Clothes Shop")
    BAKONG_MERCHANT_CITY = os.getenv("BAKONG_MERCHANT_CITY", "Phnom Penh")
    BAKONG_API_BASE_URL = os.getenv("BAKONG_API_BASE_URL", "https://api-bakong.nbc.gov.kh")
    BAKONG_API_TOKEN = os.getenv("BAKONG_API_TOKEN", "")
    KHQR_ALLOW_DEMO_CONFIRM = os.getenv("KHQR_ALLOW_DEMO_CONFIRM", "true").lower() == "true"
```

Create `apps/api/app/routes/health.py`:
```python
from flask import Blueprint, jsonify
from sqlalchemy import text
from app.extensions import db

health_bp = Blueprint("health", __name__, url_prefix="/api")


@health_bp.get("/health")
def health_check():
    db.session.execute(text("SELECT 1"))
    return jsonify({"status": "ok", "database": "connected"}), 200
```

Create `apps/api/app/routes/__init__.py`:
```python
from .health import health_bp

__all__ = ["health_bp"]
```

Create `apps/api/app/__init__.py`:
```python
import os
from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS
from app.config import Config
from app.extensions import db, migrate


def create_app(test_config: dict | None = None) -> Flask:
    load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))

    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    db.init_app(app)
    migrate.init_app(app, db)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}}, supports_credentials=True)

    from app.routes.health import health_bp
    app.register_blueprint(health_bp)

    return app
```

Create `apps/api/wsgi.py`:
```python
import os
from app import create_app

app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="127.0.0.1", port=port, debug=True)
```

Create `apps/api/pytest.ini`:
```ini
[pytest]
pythonpath = .
testpaths = tests
```

**Step 5: Run test to verify pass**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_health.py -v`
Expected: `1 passed`.

**Step 6: Commit**
```powershell
git add apps/api
git commit -m "feat(api): scaffold Flask application factory, config, and health endpoint"
```

---

### Task 3: PostgreSQL Models (`AdminUser`, `Product`, `Order`, `OrderItem`) & Initial Migration

**Files:**
- Create: `apps/api/app/models/__init__.py`
- Create: `apps/api/app/models/admin.py`
- Create: `apps/api/app/models/product.py`
- Create: `apps/api/app/models/order.py`
- Modify: `apps/api/app/__init__.py` (import models so Flask-Migrate discovers metadata)
- Create: `apps/api/tests/test_models.py`

**Step 1: Write failing model tests**

Create `apps/api/tests/test_models.py`:
```python
from decimal import Decimal
from app.extensions import db
from app.models import AdminUser, Product, Order, OrderItem


def test_admin_password_hashing(app):
    admin = AdminUser(email="admin@clothes-shop.com", name="Admin")
    admin.set_password("Secret123!")
    assert admin.password_hash != "Secret123!"
    assert admin.check_password("Secret123!") is True
    assert admin.check_password("wrong") is False


def test_product_defaults_and_serialization(app):
    p = Product(
        title="Raw Denim Jacket",
        slug="raw-denim-jacket",
        description="Heavyweight denim.",
        price=Decimal("220.00"),
        stock=10,
        image_url="/collection/ctrl-blazer.webp",
    )
    db.session.add(p)
    db.session.commit()

    payload = p.to_dict()
    assert payload["id"] == p.id
    assert payload["title"] == "Raw Denim Jacket"
    assert payload["name"] == "Raw Denim Jacket"
    assert payload["price"] == 220.0
    assert payload["stock"] == 10
    assert payload["status"] == "active"
    assert payload["thumbnail"] == "/collection/ctrl-blazer.webp"
    assert payload["image_url"] == "/collection/ctrl-blazer.webp"


def test_deleting_product_preserves_order_item_snapshot(app):
    p = Product(
        title="Linen Shirt",
        slug="linen-shirt",
        description="Breathable linen.",
        price=Decimal("45.00"),
        stock=5,
        image_url="/collection/ctrl-sweater.webp",
    )
    db.session.add(p)
    db.session.flush()

    order = Order(
        order_code="ORD-TEST-001",
        tracking_number="KH-1234567",
        customer_name="Sophea Chan",
        customer_email="sophea@example.com",
        customer_phone="012345678",
        shipping_address="House #42, St 310, BKK1, Phnom Penh, Cambodia",
        city_province="Phnom Penh",
        street_address="House #42, St 310",
        shipping_method="phnom_penh_express",
        payment_method="khqr",
        subtotal=Decimal("45.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("45.00"),
        total_khr=184500,
    )
    order.items.append(
        OrderItem(
            product_id=p.id,
            product_name=p.title,
            product_thumbnail=p.image_url,
            unit_price=p.price,
            quantity=1,
            line_total=Decimal("45.00"),
        )
    )
    db.session.add(order)
    db.session.commit()

    db.session.delete(p)
    db.session.commit()

    saved_order = db.session.query(Order).filter_by(order_code="ORD-TEST-001").one()
    assert len(saved_order.items) == 1
    assert saved_order.items[0].product_name == "Linen Shirt"
    assert saved_order.items[0].product_id is None
```

**Step 2: Run test to verify failure**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_models.py -v`
Expected: FAIL (`ImportError: cannot import name 'AdminUser'`).

**Step 3: Implement SQLAlchemy models**

Create `apps/api/app/models/admin.py`:
```python
from datetime import datetime, timezone
from werkzeug.security import check_password_hash, generate_password_hash
from app.extensions import db


class AdminUser(db.Model):
    __tablename__ = "admin_users"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    def set_password(self, raw_password: str) -> None:
        self.password_hash = generate_password_hash(raw_password)

    def check_password(self, raw_password: str) -> bool:
        return check_password_hash(self.password_hash, raw_password)

    def to_dict(self) -> dict:
        return {"id": self.id, "email": self.email, "name": self.name}
```

Create `apps/api/app/models/product.py`:
```python
from datetime import datetime, timezone
from app.extensions import db


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(180), unique=True, nullable=True, index=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False, default="")
    price = db.Column(db.Numeric(10, 2), nullable=False)
    stock = db.Column(db.Integer, nullable=False, default=0)
    image_url = db.Column(db.String(1024), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="active", index=True)  # "active" | "inactive"

    category = db.Column(db.String(80), nullable=False, default="Clothes")
    audience = db.Column(db.String(20), nullable=True, default="unisex")
    department = db.Column(db.String(30), nullable=True, default="clothes")
    subcategory = db.Column(db.String(40), nullable=True, default="tshirt")
    fabric = db.Column(db.String(160), nullable=True)
    sizes = db.Column(db.JSON, nullable=True)
    image_width = db.Column(db.Integer, nullable=True)
    image_height = db.Column(db.Integer, nullable=True)
    capsule_id = db.Column(db.String(40), nullable=True, index=True)

    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "slug": self.slug,
            "title": self.title,
            "name": self.title,
            "description": self.description,
            "price": float(self.price),
            "stock": self.stock,
            "thumbnail": self.image_url,
            "image_url": self.image_url,
            "status": self.status,
            "category": self.category,
            "audience": self.audience,
            "department": self.department,
            "subcategory": self.subcategory,
            "fabric": self.fabric,
            "sizes": self.sizes or [],
            "imageWidth": self.image_width,
            "imageHeight": self.image_height,
            "capsuleId": self.capsule_id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
```

Create `apps/api/app/models/order.py`:
```python
from datetime import datetime, timezone
from app.extensions import db


class Order(db.Model):
    __tablename__ = "orders"

    id = db.Column(db.Integer, primary_key=True)
    order_code = db.Column(db.String(64), unique=True, nullable=False, index=True)
    tracking_number = db.Column(db.String(64), nullable=False)

    customer_name = db.Column(db.String(160), nullable=False)
    customer_email = db.Column(db.String(255), nullable=False)
    customer_phone = db.Column(db.String(40), nullable=False)
    customer_telegram = db.Column(db.String(80), nullable=True)
    shipping_address = db.Column(db.Text, nullable=False)

    city_province = db.Column(db.String(80), nullable=False, default="Phnom Penh")
    khan_district = db.Column(db.String(120), nullable=True)
    sangkat_commune = db.Column(db.String(120), nullable=True)
    street_address = db.Column(db.String(255), nullable=False, default="")
    landmark = db.Column(db.String(255), nullable=True)
    order_notes = db.Column(db.Text, nullable=True)

    shipping_method = db.Column(db.String(40), nullable=False, default="phnom_penh_express")
    payment_method = db.Column(db.String(20), nullable=False, default="khqr")  # khqr | cod | card
    payment_status = db.Column(db.String(20), nullable=False, default="pending")  # pending | paid | failed
    status = db.Column(db.String(30), nullable=False, default="pending_payment")  # pending_payment | confirmed | processing | out_for_delivery | delivered | cancelled

    subtotal = db.Column(db.Numeric(10, 2), nullable=False)
    shipping_cost = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    tax = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    total = db.Column(db.Numeric(10, 2), nullable=False)
    total_khr = db.Column(db.Integer, nullable=False, default=0)

    khqr_payload = db.Column(db.Text, nullable=True)
    khqr_md5 = db.Column(db.String(64), nullable=True, index=True)
    paid_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False, index=True)

    items = db.relationship("OrderItem", back_populates="order", cascade="all, delete-orphan", lazy="selectin")

    def to_dict(self) -> dict:
        return {
            "id": self.order_code,
            "dbId": self.id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "paidAt": self.paid_at.isoformat() if self.paid_at else None,
            "trackingNumber": self.tracking_number,
            "status": self.status,
            "paymentStatus": self.payment_status,
            "subtotal": float(self.subtotal),
            "shippingCost": float(self.shipping_cost),
            "tax": float(self.tax),
            "total": float(self.total),
            "totalKhr": self.total_khr,
            "customer": {
                "name": self.customer_name,
                "email": self.customer_email,
                "phone": self.customer_phone,
                "telegram": self.customer_telegram,
                "address": self.shipping_address,
                "cityProvince": self.city_province,
                "khanDistrict": self.khan_district,
                "sangkatCommune": self.sangkat_commune,
                "streetAddress": self.street_address,
                "landmark": self.landmark,
                "shippingMethod": self.shipping_method,
                "shippingCost": float(self.shipping_cost),
                "paymentMethod": self.payment_method,
                "orderNotes": self.order_notes,
            },
            "items": [item.to_dict() for item in self.items],
        }


class OrderItem(db.Model):
    __tablename__ = "order_items"

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True)
    product_name = db.Column(db.String(200), nullable=False)
    product_thumbnail = db.Column(db.String(1024), nullable=False, default="")
    unit_price = db.Column(db.Numeric(10, 2), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    line_total = db.Column(db.Numeric(10, 2), nullable=False)

    order = db.relationship("Order", back_populates="items")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "productId": self.product_id or 0,
            "title": self.product_name,
            "thumbnail": self.product_thumbnail,
            "price": float(self.unit_price),
            "quantity": self.quantity,
            "lineTotal": float(self.line_total),
        }
```

Create `apps/api/app/models/__init__.py`:
```python
from .admin import AdminUser
from .product import Product
from .order import Order, OrderItem

__all__ = ["AdminUser", "Product", "Order", "OrderItem"]
```

Update `apps/api/app/__init__.py` to import `from app import models` inside `create_app()`.

**Step 4: Run model tests**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_models.py -v`
Expected: `3 passed`.

**Step 5: Initialize PostgreSQL database & Flask-Migrate**

Create `apps/api/.env` from `.env.example`, start PostgreSQL (`docker compose up -d db` OR create database `clothes_shop` in local PostgreSQL 18 via `psql -U postgres -c "CREATE DATABASE clothes_shop;"`), then run:
```powershell
Push-Location apps\api
$env:FLASK_APP = "wsgi:app"
.\.venv\Scripts\flask.exe db init
.\.venv\Scripts\flask.exe db migrate -m "initial schema: admin_users, products, orders, order_items"
.\.venv\Scripts\flask.exe db upgrade
Pop-Location
```
Expected: Alembic migration created under `apps/api/migrations/versions/` and cleanly applied to PostgreSQL `clothes_shop`.

**Step 6: Commit**
```powershell
git add apps/api
git commit -m "feat(api): add PostgreSQL SQLAlchemy models and initial Alembic migration"
```

---

### Task 4: Export Product Catalog Fixture & Idempotent `flask seed` CLI (TDD)

**Files:**
- Create: `apps/api/app/seed_data.json` (generated from `apps/web/data/products.ts` — all 45 products + capsule assignments)
- Create: `apps/api/app/seed.py`
- Modify: `apps/api/app/__init__.py` (register `flask seed` CLI command)
- Create: `apps/api/tests/test_seed.py`

**Step 1: Generate `apps/api/app/seed_data.json` from `apps/web/data/products.ts`**

Run a one-off Node extraction script (using `npx --prefix apps/web tsx` or Node `stripTypeScriptTypes` on Node v22) to convert `apps/web/data/products.ts` (`products` + `CAPSULE_CATEGORIES`) into `apps/api/app/seed_data.json` containing `{ "capsules": [...], "products": [...] }`, tagging each product in a capsule with its `capsule_id` (`core`, `outerwear`, `knitwear`, `denim`). Verify the JSON contains all 45 products.

**Step 2: Write failing seed idempotency test**

Create `apps/api/tests/test_seed.py`:
```python
from app.extensions import db
from app.models import AdminUser, Product
from app.seed import seed_database


def test_seed_database_is_idempotent(app):
    seed_database()
    first_product_count = db.session.query(Product).count()
    first_admin_count = db.session.query(AdminUser).count()

    assert first_product_count >= 40
    assert first_admin_count == 1

    seed_database()
    assert db.session.query(Product).count() == first_product_count
    assert db.session.query(AdminUser).count() == 1
```

**Step 3: Implement `apps/api/app/seed.py`**

```python
import json
import os
from decimal import Decimal
import click
from sqlalchemy import text
from app.extensions import db
from app.models import AdminUser, Product

SEED_DATA_PATH = os.path.join(os.path.dirname(__file__), "seed_data.json")


def seed_database() -> tuple[int, int]:
    # 1. Seed default AdminUser
    admin_email = os.getenv("ADMIN_EMAIL", "admin@clothes-shop.com").strip().lower()
    admin_password = os.getenv("ADMIN_PASSWORD", "Admin123!")
    admin_name = os.getenv("ADMIN_NAME", "Clothes Shop Admin")

    created_admins = 0
    if not db.session.query(AdminUser).filter_by(email=admin_email).first():
        admin = AdminUser(email=admin_email, name=admin_name)
        admin.set_password(admin_password)
        db.session.add(admin)
        created_admins = 1

    # 2. Seed products idempotently (preserving IDs so links/capsules match)
    with open(SEED_DATA_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    capsule_lookup: dict[int, str] = {}
    for cap in data.get("capsules", []):
        for pid in cap.get("productIds", []):
            capsule_lookup[pid] = cap["id"]

    created_products = 0
    for item in data.get("products", []):
        existing = db.session.get(Product, item["id"])
        if existing:
            continue
        product = Product(
            id=item["id"],
            slug=item.get("slug") or f"product-{item['id']}",
            title=item["title"],
            description=item.get("description", ""),
            price=Decimal(str(item["price"])),
            stock=int(item.get("stock", 0)),
            image_url=item["thumbnail"],
            status="active",
            category=item.get("category", "Clothes"),
            audience=item.get("audience"),
            department=item.get("department"),
            subcategory=item.get("subcategory"),
            fabric=item.get("fabric"),
            sizes=item.get("sizes", []),
            image_width=item.get("imageWidth"),
            image_height=item.get("imageHeight"),
            capsule_id=capsule_lookup.get(item["id"]),
        )
        db.session.add(product)
        created_products += 1

    db.session.commit()

    # Reset PostgreSQL sequence after explicit ID inserts
    if db.engine.dialect.name == "postgresql":
        db.session.execute(
            text(
                "SELECT setval(pg_get_serial_sequence('products', 'id'), "
                "COALESCE((SELECT MAX(id) FROM products), 1), true)"
            )
        )
        db.session.commit()

    return created_admins, created_products


def register_cli(app):
    @app.cli.command("seed")
    def seed_command():
        """Seed default admin account and initial product catalog."""
        admins, products = seed_database()
        click.echo(f"Seed complete: {admins} admin(s) added, {products} product(s) added.")
```

Register `register_cli(app)` in `apps/api/app/__init__.py`.

**Step 4: Run test & seed PostgreSQL**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_seed.py -v
Push-Location apps\api; $env:FLASK_APP="wsgi:app"; .\.venv\Scripts\flask.exe seed; Pop-Location
```
Expected: Test passes; PostgreSQL seeded with 1 admin + 45 products (and running `flask seed` a second time adds 0 duplicates).

**Step 5: Commit**
```powershell
git add apps/api
git commit -m "feat(api): add catalog seed fixture and idempotent flask seed command"
```

---

## Phase 2: Public APIs, Hybrid Bakong KHQR & Atomic Orders

### Task 5: Public Product & Capsule Endpoints (TDD)

**Files:**
- Create: `apps/api/app/routes/products.py`
- Modify: `apps/api/app/__init__.py` (register `products_bp`)
- Create: `apps/api/tests/test_products_api.py`

**Step 1: Write failing tests**

Create `apps/api/tests/test_products_api.py` covering:
- `GET /api/products` returns ONLY `status == "active"` products (hides `"inactive"`).
- `GET /api/products?q=denim&audience=men&sort=price-asc` filters and sorts correctly.
- `GET /api/products/<id>` returns `200` for active product, `404` for inactive or non-existent product.
- `GET /api/capsules` returns the 4 curated capsules (`core`, `outerwear`, `knitwear`, `denim`) containing only active products.

**Step 2: Implement `apps/api/app/routes/products.py`**

Define `CAPSULE_META` matching the 4 lookbook capsules (`core`, `outerwear`, `knitwear`, `denim`), expose:
- `GET /api/products` — filters `Product.status == "active"`, optional `q` (ILIKE across title/description/category/fabric), `audience` (matches `audience` or `"unisex"`), `dept`/`department`, `subcategory`, `sort` (`price-asc`, `price-desc`, default `id ASC`).
- `GET /api/products/<int:product_id>` — returns `404` if missing or `status != "active"`.
- `GET /api/capsules` — queries active products where `capsule_id` is set, groups by `CAPSULE_META`, returns `{"capsules": [{"capsule": {...}, "products": [...]}]}`.

**Step 3: Run pytest & commit**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_products_api.py -v`
Expected: All product & capsule tests PASS. Commit `feat(api): add public products and capsules REST endpoints`.

---

### Task 6: Hybrid EMVCo Bakong KHQR Service (TDD)

**Files:**
- Create: `apps/api/app/services/__init__.py`
- Create: `apps/api/app/services/khqr.py`
- Create: `apps/api/tests/test_khqr_service.py`

**Step 1: Write failing unit tests for KHQR TLV encoding, CRC-16/CCITT-FALSE, MD5 & Bakong verifier**

Create `apps/api/tests/test_khqr_service.py`:
```python
from decimal import Decimal
from app.services.khqr import crc16_ccitt_false, generate_khqr, verify_khqr_crc


def test_crc16_ccitt_false_standard_vector():
    assert crc16_ccitt_false("123456789") == "29B1"


def test_generate_khqr_produces_valid_emvco_payload_and_crc():
    result = generate_khqr(
        bakong_account_id="clothes_shop@aclb",
        merchant_name="Clothes Shop",
        merchant_city="Phnom Penh",
        amount=Decimal("42.50"),
        currency="USD",
        bill_number="ORD-2026-001",
    )
    qr = result["qr_string"]
    assert qr.startswith("000201010212")  # EMVCo v01, Dynamic QR (12)
    assert "clothes_shop@aclb" in qr
    assert "5303840" in qr  # USD = 840
    assert "540542.50" in qr
    assert "5802KH" in qr
    assert len(result["md5"]) == 32
    assert verify_khqr_crc(qr) is True
```

**Step 2: Implement `apps/api/app/services/khqr.py`**

Implement:
- `tlv(tag: str, value: str) -> str`
- `crc16_ccitt_false(payload: str) -> str` (poly `0x1021`, init `0xFFFF`, 4-char uppercase hex)
- `verify_khqr_crc(qr_string: str) -> bool`
- `generate_khqr(bakong_account_id, merchant_name, merchant_city, amount, currency="USD", bill_number="") -> dict` returning `{"qr_string", "md5", "amount", "currency", "merchant_name", "bakong_account_id"}`:
  - Tag `00` = `"01"`
  - Tag `01` = `"12"` (dynamic)
  - Tag `29` = `tlv("00", bakong_account_id)` (Bakong Individual Account Information)
  - Tag `52` = `"5999"` (MCC)
  - Tag `53` = `"840"` (USD) or `"116"` (KHR)
  - Tag `54` = formatted amount (`f"{amount:.2f}"` for USD, `str(int(round(amount)))` for KHR)
  - Tag `58` = `"KH"`
  - Tag `59` = `merchant_name[:25]`
  - Tag `60` = `merchant_city[:15]`
  - Tag `62` = `tlv("01", bill_number[:25]) + tlv("07", "WEB")`
  - Tag `63` = CRC-16/CCITT-FALSE over `payload + "6304"`
- `check_bakong_payment(md5_hash: str, api_base_url: str, api_token: str) -> dict`:
  - If `not api_token`: return `{"configured": False, "paid": False, "message": "Bakong API token not configured; demo confirmation available."}`
  - Else POST `{api_base_url}/v1/check_transaction_by_md5` with `Authorization: Bearer {api_token}` and JSON `{"md5": md5_hash}`, timeout 10s; return `{"configured": True, "paid": data.get("responseCode") == 0, "raw": data}`.

**Step 3: Run tests & commit**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_khqr_service.py -v`
Expected: All KHQR tests PASS. Commit `feat(api): implement hybrid EMVCo Bakong KHQR generator and verifier`.

---

### Task 7: Pricing Service & Atomic Order Creation / KHQR Payment Endpoints (TDD)

**Files:**
- Create: `apps/api/app/services/pricing.py`
- Create: `apps/api/app/services/orders.py`
- Create: `apps/api/app/routes/orders.py`
- Modify: `apps/api/app/__init__.py` (register `orders_bp`)
- Create: `apps/api/tests/test_orders_api.py`

**Step 1: Write failing order & KHQR endpoint tests**

Create `apps/api/tests/test_orders_api.py` testing:
1. `POST /api/orders` with valid guest info (Full Name, Email, Phone, Address) + KHQR payment:
   - Ignores tampered client prices, recalculates exact subtotal/shipping/total from DB.
   - Decrements product `stock` in DB.
   - Persists `Order` (`payment_status="pending"`, `status="pending_payment"`) and `OrderItem` rows.
   - Returns `201` with `order` and `khqr` (`qr_string`, `md5`, `mode="demo"` when token unset).
2. `POST /api/orders` rejects missing email (`400`), inactive product (`400`), or insufficient stock (`409`) without partially decrementing stock.
3. `POST /api/orders/<order_code>/khqr/confirm-demo` marks `payment_status="paid"`, `status="confirmed"`, sets `paid_at`, and is idempotent.
4. `GET /api/orders/<order_code>` returns full order summary + line items (`404` for unknown code).
5. `POST /api/orders` with `paymentMethod="cod"` creates order immediately with `status="confirmed"`, `payment_status="pending"`.

**Step 2: Implement `pricing.py`, `orders.py`, and `routes/orders.py`**

- `apps/api/app/services/pricing.py`:
  - `KHR_RATE = 4100`
  - `calculate_shipping(subtotal: Decimal, shipping_method: str, city_province: str) -> Decimal`:
    - If `city_province != "Phnom Penh"` or `shipping_method == "provincial"`: `Decimal("2.50")`
    - If `subtotal >= Decimal("30.00")`: `Decimal("0.00")`
    - If `shipping_method == "phnom_penh_standard"`: `Decimal("1.00")`
    - Default `phnom_penh_express`: `Decimal("1.50")`
- `apps/api/app/services/orders.py`:
  - Validate required fields: `customer.name` (len >= 2), `customer.email` (valid format, REQUIRED per Final Project spec!), `customer.phone` (len >= 8), `customer.address` or `customer.streetAddress` (len >= 3), `items` non-empty.
  - Lock rows with `.with_for_update()` when dialect is PostgreSQL; verify each product exists, `status == "active"`, and `stock >= qty`; decrement `product.stock -= qty`.
  - Generate `order_code` (`ORD-...`) and `tracking_number` (`KH-...`).
  - For `payment_method == "khqr"`: generate KHQR payload via `generate_khqr(...)`, save `khqr_payload` and `khqr_md5` on `Order`, set `status = "pending_payment"`, `payment_status = "pending"`.
  - For `payment_method == "cod"`: set `status = "confirmed"`, `payment_status = "pending"`.
  - Commit transaction atomically.
- `apps/api/app/routes/orders.py`:
  - `POST /api/orders`
  - `GET /api/orders/<order_code>`
  - `POST /api/orders/<order_code>/khqr/verify` (calls `check_bakong_payment`; if paid, updates order to `payment_status="paid"`, `status="confirmed"`, `paid_at=now`)
  - `POST /api/orders/<order_code>/khqr/confirm-demo` (allowed only when `app.config["KHQR_ALLOW_DEMO_CONFIRM"]` is True; returns `403` otherwise)

**Step 3: Run tests & commit**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_orders_api.py -v`
Expected: All order creation, validation, stock decrement, and KHQR verification tests PASS. Commit `feat(api): add atomic order creation and hybrid KHQR verification endpoints`.

---

## Phase 3: Admin Authentication & Admin CRUD APIs

### Task 8: Admin Session Auth Endpoints & `@admin_required` Decorator (TDD)

**Files:**
- Create: `apps/api/app/routes/admin_auth.py`
- Modify: `apps/api/app/__init__.py` (register `admin_auth_bp`)
- Create: `apps/api/tests/test_admin_auth.py`

**Step 1: Write failing tests**
- `GET /api/admin/me` without session returns `401`.
- `POST /api/admin/login` with wrong password returns `401`.
- `POST /api/admin/login` with valid credentials sets session cookie and returns `200` + admin info; subsequent `GET /api/admin/me` returns `200`.
- `POST /api/admin/logout` clears session; subsequent `GET /api/admin/me` returns `401`.

**Step 2: Implement `apps/api/app/routes/admin_auth.py`**
- Provide reusable `admin_required` decorator checking `session.get("admin_id")` against `AdminUser`.
- Set `session.permanent = True` on login.

**Step 3: Run tests & commit**

Run: `apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_admin_auth.py -v`
Expected: All auth tests PASS. Commit `feat(api): add admin session authentication and guard decorator`.

---

### Task 9: Admin Product CRUD & Admin Order History Endpoints (TDD)

**Files:**
- Create: `apps/api/app/routes/admin_products.py`
- Create: `apps/api/app/routes/admin_orders.py`
- Modify: `apps/api/app/__init__.py` (register `admin_products_bp`, `admin_orders_bp`)
- Create: `apps/api/tests/test_admin_products_api.py`
- Create: `apps/api/tests/test_admin_orders_api.py`

**Step 1: Write failing tests**
- `test_admin_products_api.py`:
  - Unauthenticated requests to `/api/admin/products` return `401`.
  - Authenticated `POST /api/admin/products` creates product with `name`/`title`, `description`, `price`, `stock`, `image_url`, `status` (`active` or `inactive`); validates negative price/stock (`400`) and invalid status (`400`).
  - `GET /api/admin/products` returns both `active` and `inactive` products.
  - `PUT /api/admin/products/<id>` updates fields and toggles `status` between `active` and `inactive` (and verify public `GET /api/products` immediately hides inactive product!).
  - `DELETE /api/admin/products/<id>` deletes product and returns `200` even if referenced by an existing order.
- `test_admin_orders_api.py`:
  - Unauthenticated requests return `401`.
  - `GET /api/admin/orders` returns all orders sorted newest-first with `id` (`order_code`), `customer.name`, `customer.phone`, `total`, `createdAt`, `status`, `paymentStatus`.
  - `GET /api/admin/orders/<order_code>` returns full order including `items` (name, quantity, unit price, lineTotal), `subtotal`, `shippingCost`, `total`, and full `customer.address`.
  - `PATCH /api/admin/orders/<order_code>/status` updates status among valid statuses (`confirmed`, `processing`, `out_for_delivery`, `delivered`, `cancelled`).

**Step 2: Implement `admin_products.py` and `admin_orders.py`**

Accept both `name` and `title` keys on create/edit payloads (and both `image_url` and `thumbnail`) so any client form or API test works cleanly. Auto-generate unique `slug` from title on creation if omitted.

**Step 3: Run full backend test suite & commit**

Run: `npm run test:api`
Expected: Every test across all test modules PASSES. Commit `feat(api): add admin product CRUD and order history endpoints`.

---

## Phase 4: Next.js 16 SSR Integration, Share Buttons & Hybrid KHQR Checkout

### Task 10: Configure Next.js API Proxy, Image Safety, Typed API Client & Shared Pricing

**Files:**
- Modify: `apps/web/package.json` (add `qrcode.react`)
- Modify: `apps/web/next.config.ts`
- Modify: `apps/web/types/index.ts`
- Create: `apps/web/lib/api.ts`
- Create: `apps/web/lib/pricing.ts`
- Create: `apps/web/.env.local.example`

**Step 1: Install `qrcode.react` and check Next.js 16 bundled docs**

Run:
```powershell
npm --prefix apps/web install qrcode.react
```
Check `apps/web/node_modules/next/dist/docs/` for `next.config` rewrites, `images`, and `generateMetadata` in Next.js 16.4.2 before editing.

**Step 2: Update `apps/web/next.config.ts`**

```ts
import type { NextConfig } from "next";

const apiInternalUrl = process.env.API_INTERNAL_URL || "http://127.0.0.1:5000";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl}/api/:path*`,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
    cpus: 1,
  },
};

export default nextConfig;
```
*(Why `images.unoptimized: true` + `remotePatterns`: Admin can enter ANY external Image URL or local `/collection/...` path without triggering Next.js domain allowlist runtime crashes.)*

**Step 3: Update `apps/web/types/index.ts`**
- Add `ProductStatus = "active" | "inactive"`.
- Add `status?: ProductStatus`, `image_url?: string`, `capsuleId?: string | null` to `Product`.
- Add `maxStock?: number` to `CartItem`.
- Add `paymentStatus?: "pending" | "paid" | "failed"` and `"pending_payment" | "cancelled"` to `Order.status`.
- Add `KhqrPayload`, `CapsuleGroup`, and `AdminUser` types.

**Step 4: Create `apps/web/lib/pricing.ts` and `apps/web/lib/api.ts`**
- `lib/pricing.ts`: exports `FREE_PP_SHIPPING_THRESHOLD = 30`, `calculateShipping(subtotal, method, cityProvince)`, `calculateOrderTotals(subtotal, method, cityProvince)` matching Flask `services/pricing.py` 1-to-1.
- `lib/api.ts`:
  - `getServerApiBase()` -> `process.env.API_INTERNAL_URL || "http://127.0.0.1:5000"`
  - `serverGetProducts()`, `serverGetProductById(id)`, `serverGetCapsules()`, `serverGetOrderByCode(orderCode)` — all use `{ cache: "no-store" }` for live SSR!
  - Client helpers using relative `/api/...` with `credentials: "include"`: `createOrder()`, `verifyKhqr()`, `confirmDemoKhqr()`, `adminLogin()`, `adminLogout()`, `adminMe()`, `adminGetProducts()`, `adminGetProduct(id)`, `adminCreateProduct()`, `adminUpdateProduct()`, `adminDeleteProduct()`, `adminGetOrders()`, `adminGetOrder(code)`, `adminUpdateOrderStatus()`.

**Step 5: Verify TypeScript compilation & commit**

Run: `npm --prefix apps/web exec tsc -- --noEmit`
Expected: 0 TypeScript errors. Commit `feat(web): add Flask API client, Next.js /api rewrite proxy, and unified pricing`.

---

### Task 11: Upgrade Public Pages to Live SSR + Description/Add-to-Cart Cards + Facebook/Telegram Share

**Files:**
- Create: `apps/web/components/QuickAddButton.tsx`
- Create: `apps/web/components/ShareButtons.tsx`
- Modify: `apps/web/components/ClothingRack.tsx` (accept `capsuleGroups: CapsuleGroup[]` prop instead of importing `@/data/products`)
- Modify: `apps/web/components/ProductCard.tsx` (show Description excerpt + View Details + direct Add to Cart via `QuickAddButton`)
- Modify: `apps/web/app/page.tsx` (`export const dynamic = "force-dynamic"`, async SSR fetch from Flask, render description + View Details + Add to Cart on product grid)
- Modify: `apps/web/app/catalog/page.tsx` (async SSR fetch from Flask)
- Modify: `apps/web/app/products/[id]/page.tsx` (async SSR fetch from Flask, add `generateMetadata()` with Open Graph tags, mount `<ShareButtons />`)

**Step 1: Create `QuickAddButton.tsx`**
- Client component accepting `{ product: Product; compact?: boolean }`.
- Calls `useCart().addItem({ productId: product.id, title: product.title, price: product.price, thumbnail: product.thumbnail, maxStock: product.stock }, 1, product.stock)`.
- Disables cleanly when `product.stock <= 0` ("Out of Stock").

**Step 2: Create `ShareButtons.tsx`**
- Client component accepting `{ productId: number; title: string; price: number }`.
- Computes canonical URL using `NEXT_PUBLIC_SITE_URL` + `window.location.origin` fallback: `${origin}/products/${productId}`.
- Renders 3 editorial buttons matching the `Clothes™` palette:
  - **Share on Facebook**: opens `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` (`target="_blank" rel="noopener noreferrer"`).
  - **Share on Telegram**: opens `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(`${title} — $${price.toFixed(2)} at Clothes™ Shop`)}`.
  - **Copy Link**: copies URL to clipboard with `"Copied!"` confirmation feedback.

**Step 3: Refactor `ClothingRack.tsx`, `ProductCard.tsx`, `app/page.tsx`, `app/catalog/page.tsx`, `app/products/[id]/page.tsx`**
- Remove ALL imports of `@/data/products` from `app/page.tsx`, `app/catalog/page.tsx`, `app/products/[id]/page.tsx`, and `components/ClothingRack.tsx`.
- On `app/page.tsx`:
  - Add `export const dynamic = "force-dynamic";`.
  - `const [allProducts, capsuleGroups] = await Promise.all([serverGetProducts(), serverGetCapsules()]);`
  - Pass `capsuleGroups={capsuleGroups}` into `<ClothingRack capsuleGroups={capsuleGroups} />`.
  - Show a prominent "Featured Products" / "Most Loved This Week" grid displaying **Thumbnail**, **Name**, **Description** (`line-clamp-2`), **Price**, **View Details** link, and `<QuickAddButton product={product} />`.
- On `app/products/[id]/page.tsx`:
  - Add `generateMetadata()` fetching `serverGetProductById(productId)` and returning `title`, `description`, and `openGraph` (`title`, `description`, `images`, `type: "website"`).
  - Render stock status badge, `<AddToCartButton product={product} />`, and `<ShareButtons productId={product.id} title={product.title} price={product.price} />`.

**Step 4: Verify `tsc` and SSR HTML response**

Run: `npm --prefix apps/web exec tsc -- --noEmit`
Expected: 0 errors. Commit `feat(web): wire Home, Catalog, and Product Detail to Flask SSR with social sharing`.

---

### Task 12: Unify Cart, Checkout with Hybrid Bakong KHQR, and DB-Backed Order Confirmation

**Files:**
- Create: `apps/web/components/KhqrPaymentPanel.tsx`
- Modify: `apps/web/context/CartContext.tsx` (remove hardcoded 10% tax; align with `lib/pricing.ts`; store `maxStock` on `CartItem`)
- Modify: `apps/web/components/CartItemRow.tsx` (remove `@/data/products` import; use `item.maxStock ?? 99`)
- Modify: `apps/web/components/OrderSummary.tsx` (remove conflicting 8% tax / $100 / $15 shipping copy; align with $30 free PP shipping & VAT-included totals)
- Modify: `apps/web/lib/validation.ts` (make **Email** REQUIRED with format validation per Final Project spec)
- Modify: `apps/web/app/checkout/page.tsx` (POST to `/api/orders`, open `KhqrPaymentPanel` for KHQR orders, clear selected cart & navigate to `/invoice/${order.id}` on payment confirmation or COD completion)
- Modify: `apps/web/app/invoice/[orderId]/page.tsx` (`export const dynamic = "force-dynamic"`, fetch order from Flask via `serverGetOrderByCode(orderId)`, pass `initialOrder` to `InvoiceClient`)
- Modify: `apps/web/components/InvoiceClient.tsx` (accept `initialOrder: Order | null`, display `paymentStatus` & `status` from DB, retain Print + Download `.html` invoice)

**Step 1: Build `KhqrPaymentPanel.tsx`**
- Props: `{ order: Order; khqr: KhqrPayload; onPaymentConfirmed: (updatedOrder: Order) => void }`.
- Renders an authentic Bakong KHQR card (Bakong crimson `#E1232E` header bar with KHQR badge, merchant name `Clothes Shop`, exact `$XX.XX USD` & `≈ XX,XXX ៛` total, `QRCodeSVG` from `qrcode.react` encoding `khqr.qr_string`, Order ID bill reference).
- Behavior:
  - If `khqr.mode === "live"`: polls `POST /api/orders/${order.id}/khqr/verify` every 3 seconds + provides manual "Check Payment Status" button; auto-redirects on `paid === true`.
  - If `khqr.demoConfirmEnabled === true` (default for grading when no Bakong token is set): displays a clear **"Simulate KHQR Payment Completed (Demo Mode)"** button calling `POST /api/orders/${order.id}/khqr/confirm-demo` + a notice explaining how to enable live Bakong polling via `BAKONG_API_TOKEN`.

**Step 2: Wire Checkout -> Flask `POST /api/orders` -> Confirmation**
- Make Email required in `lib/validation.ts` (and show red `*` on the Email label in `checkout/page.tsx`).
- On Checkout submit:
  - Call `createOrder(...)` -> Flask validates stock, decrements stock, persists order to PostgreSQL, returns `{ order, khqr }`.
  - If `paymentMethod === "khqr"`: show `KhqrPaymentPanel` with the real generated KHQR code for that saved order; once confirmed (live poll or demo confirm), call `removeSelectedItems()` and `router.push(`/invoice/${order.id}`)`.
  - If `paymentMethod === "cod"` (or `"card"`): call `removeSelectedItems()` and `router.push(`/invoice/${order.id}`)` immediately.
  - Display clear server error banners (e.g. insufficient stock / validation errors) without losing form state.

**Step 3: Upgrade `/invoice/[orderId]` to DB-backed SSR**
- `app/invoice/[orderId]/page.tsx` fetches `const order = await serverGetOrderByCode(orderId)` on the server and renders `<InvoiceClient orderId={orderId} initialOrder={order} />`.
- Remove `@/lib/orders` `localStorage` lookup from `InvoiceClient.tsx` and `checkout/page.tsx`.

**Step 4: Verify `tsc` & commit**

Run: `npm --prefix apps/web exec tsc -- --noEmit`
Expected: 0 errors. Commit `feat(web): connect cart, hybrid KHQR checkout, and SSR order confirmation to Flask API`.

---

## Phase 5: Admin Portal (Inventory CRUD & Order History)

### Task 13: Build Login-Protected Admin Portal (`/admin/*`)

**Files:**
- Create: `apps/web/components/admin/AdminGuard.tsx`
- Create: `apps/web/components/admin/AdminProductTable.tsx`
- Create: `apps/web/components/admin/AdminProductForm.tsx`
- Create: `apps/web/app/admin/layout.tsx`
- Create: `apps/web/app/admin/login/page.tsx`
- Create: `apps/web/app/admin/page.tsx` (redirects to `/admin/products`)
- Create: `apps/web/app/admin/products/page.tsx`
- Create: `apps/web/app/admin/products/new/page.tsx`
- Create: `apps/web/app/admin/products/[id]/edit/page.tsx`
- Create: `apps/web/app/admin/orders/page.tsx`
- Create: `apps/web/app/admin/orders/[id]/page.tsx`
- Modify: `apps/web/components/Header.tsx` (add subtle "Admin" link in footer/header utility bar for easy navigation during demo)

**Step 1: Build Admin Layout, Guard & Login (`/admin/login`)**
- Style in the exact `Clothes™` editorial design language (`bg-backdrop`, `bg-paper`, `border-border`, `text-ink`, `font-mono` tables, `type-display` headings, terracotta accents).
- `AdminGuard`: calls `GET /api/admin/me`; redirects to `/admin/login` if `401`; shows top/side navigation (`Products`, `Orders`, `View Storefront`, `Sign Out`).
- `/admin/login`: email + password form calling `POST /api/admin/login`, redirecting to `/admin/products` on success, showing clear invalid-credentials error on `401`.

**Step 2: Build Admin Product List (`/admin/products`)**
- Table columns (per Requirement 3.2):
  - **ID**
  - **Thumbnail + Name**
  - **Price** (`$XX.XX`)
  - **Stock** (with low-stock/out-of-stock highlight)
  - **Status** (`Active` green badge / `Inactive` muted badge)
  - **Actions**: **Edit** (`/admin/products/[id]/edit`) and **Delete** (confirmation prompt -> `DELETE /api/admin/products/[id]` -> live state refresh).
- Top header includes search filter and **+ Add New Product** button (`/admin/products/new`).

**Step 3: Build Shared Create/Edit Product Form (`AdminProductForm.tsx`)**
- Required fields (per Requirement 3.2):
  - **Name** (`text`, required)
  - **Description** (`textarea`, required)
  - **Price (USD)** (`number`, step `0.01`, min `0`, required)
  - **Stock Quantity** (`number`, step `1`, min `0`, required)
  - **Image URL** (`text`, required, supports `/collection/...` or `https://...`, with live image preview card)
  - **Status** (`select`: `Active` / `Inactive`)
- Optional collapsible "Catalog Details" section (Category, Audience, Department, Subcategory, Fabric) pre-filled with sensible defaults (`Clothes`, `unisex`, `clothes`, `tshirt`) so admins only need the 6 required fields to create a product.
- Used by both `/admin/products/new` (`POST /api/admin/products`) and `/admin/products/[id]/edit` (`PUT /api/admin/products/[id]`).

**Step 4: Build Admin Order History (`/admin/orders`) & Order Detail (`/admin/orders/[id]`)**
- `/admin/orders` table columns (per Requirement 3.2):
  - **Order ID** (`order.id`)
  - **Customer Name** (`order.customer.name`)
  - **Phone Number** (`order.customer.phone`)
  - **Total Amount** (`$XX.XX USD` + KHR)
  - **Payment / Order Status** badges
  - **Order Date** (formatted timestamp)
  - **Action**: **View Order Details** (`/admin/orders/[id]`)
- `/admin/orders/[id]` detail page:
  - Order summary header with status updater dropdown (`PATCH /api/admin/orders/<id>/status`).
  - Customer info & full **Shipping Address** (street, sangkat, khan, province, landmark, notes, phone, email, telegram).
  - Purchased items table: Product Name, Quantity, Unit Price, Line Total.
  - Pricing breakdown: **Subtotal**, Shipping Cost, **Total Amount** (USD & KHR).

**Step 5: Verify TypeScript & ESLint, then commit**

Run:
```powershell
npm --prefix apps/web exec tsc -- --noEmit
npm run lint:web
```
Expected: 0 TypeScript errors and clean lint. Commit `feat(web): add login-protected admin portal for product CRUD and order history`.

---

## Phase 6: Full-Stack Verification & Documentation

### Task 14: End-to-End Verification, SSR Build Proof & Documentation Update

**Files:**
- Modify: `README.md` (document monorepo setup, PostgreSQL setup, Flask API, Bakong KHQR config, Admin credentials, and SSR proof)

**Step 1: Run complete automated backend test suite**

Run: `npm run test:api`
Expected: All pytest tests PASS (0 failures, 0 errors).

**Step 2: Run Next.js production build and verify SSR route markers**

Run: `npm run build:web`
Expected: Build succeeds and route table shows dynamic SSR (`ƒ`) for:
- `ƒ /`
- `ƒ /catalog`
- `ƒ /products/[id]`
- `ƒ /invoice/[orderId]`

**Step 3: Boot both services and verify end-to-end flows**

Run: `npm run dev` (starts Flask on `http://127.0.0.1:5000` and Next.js on `http://localhost:3000`).
Verify each requirement end-to-end:
1. `curl.exe -s http://localhost:3000/ | Select-String "Raw Denim Jacket"` — proves Home page HTML is server-rendered from PostgreSQL.
2. `curl.exe -s http://localhost:3000/products/1 | Select-String "og:title"` — proves Product Detail SSR + Open Graph metadata.
3. Public flow in browser:
   - Browse Home `/` -> see product cards with Name, Price, Description, Thumbnail, View Details, Add to Cart.
   - Open `/products/1` -> see full details, stock status, quantity selector, Add to Cart, Facebook & Telegram share buttons.
   - Open `/cart` -> adjust quantity, verify subtotal/total match checkout, proceed to `/checkout`.
   - Complete Guest Checkout (Full Name, Email, Phone, Shipping Address) with **KHQR** -> verify real scannable KHQR code appears for exact amount -> confirm payment -> redirected to `/invoice/ORD-...` showing Order ID, customer details, Total Amount (and verify refreshing the page still loads from PostgreSQL!).
4. Admin flow in browser:
   - Visit `/admin/products` while logged out -> redirected to `/admin/login`.
   - Sign in with seeded admin credentials -> see product table with ID, Name, Price, Stock (confirm purchased item's stock decremented!), Status.
   - Add a new product with an external `https://...` Image URL -> verify it appears on `/` and `/catalog` via SSR immediately.
   - Edit product status to `Inactive` -> verify it disappears from public `/` & `/catalog`, still shows in Admin Product List.
   - Delete the test product -> verify removal succeeds cleanly.
   - Visit `/admin/orders` -> see newly created order -> click **View Order Details** -> verify purchased items, quantities, subtotal, and shipping address.

**Step 4: Update root `README.md` & Commit**

Document prerequisites (Node 22+, Python 3.14 via `py`, PostgreSQL 18 or Docker), `.env` setup, DB migrate & seed commands, `npm run dev`, default admin login, and Bakong KHQR configuration. Commit `docs: update README for Next.js + Flask PostgreSQL monorepo`.

---

## Re-Plan Triggers (Stop and Re-Evaluate If Any Occur)

- `psycopg[binary]` fails to install on Python 3.14 -> switch driver to pure-Python `psycopg` (`psycopg>=3.2.4`) or `pg8000` (`postgresql+pg8000://`).
- PostgreSQL 18 local service uses a non-default port/password or Docker Desktop is not running -> verify service/credentials before running `flask db upgrade`.
- `apps/web/node_modules/next/dist/docs/` documents breaking changes in Next.js 16.4.2 for `rewrites`, `generateMetadata`, or `images` -> adapt Task 10/11 signatures to match bundled docs exactly.
- User obtains a live Bakong Developer Token and wants live webhook/polling tested against Bakong sandbox/production -> configure `BAKONG_API_TOKEN` & `BAKONG_API_BASE_URL` in `apps/api/.env` and verify `POST /api/orders/<order_code>/khqr/verify`.

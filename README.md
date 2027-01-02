# Clothes™ Shop

Full-stack e-commerce monorepo pairing a **Next.js 16 (App Router SSR)** storefront and admin portal (`apps/web`) with a **Flask 3.1** REST API (`apps/api`), **PostgreSQL 18** (3NF normalized schema), and hybrid **Bakong KHQR** payment support (`bakong-khqr`).

## Overview

**Clothes™ Shop** delivers:

- **Public Storefront (Server-Side Rendered):** Home page product grid (Name, Price, Description, Thumbnail, View Details, Add to Cart), full catalog with search/filter/sort, and Product Detail pages with live stock status, quantity selector, Open Graph metadata, and Facebook/Telegram/Copy share actions.
- **Cart & Guest Checkout:** Persistent shopping bag drawer and `/cart` page with unified pricing (`$30` free Phnom Penh shipping threshold, VAT-included totals), required guest checkout fields (Full Name, Email Address, Phone Number, Shipping Address), and atomic stock validation/decrement in PostgreSQL.
- **Hybrid Bakong KHQR Payments:** Generates EMVCo-compliant KHQR strings with `bakong-khqr` on the server and renders scannable QR codes with `qrcode.react`. Supports **Demo Mode** (instant confirmation endpoint for local grading) and **Live Mode** (Bakong API verification polling).
- **DB-Backed Order Confirmation (SSR):** `/invoice/[orderId]` loads orders directly from PostgreSQL on the server with printable layout and standalone HTML invoice download.
- **Login-Protected Admin Portal:** Dedicated session-authenticated `/admin` shell (collapsible dark sidebar, sticky topbar, isolated from storefront chrome) covering Admin Login (`/admin/login`), Dashboard Overview (`/admin/dashboard` with paid revenue KPIs, 7D/30D/90D sales chart, recent orders, top products, and low-stock watch), Product CRUD with live Image URL preview (`/admin/products`, `/admin/products/new`, `/admin/products/[id]/edit`), and Orders Pipeline with status tabs, payment/date filters, and guarded quick-action buttons (`/admin/orders`, `/admin/orders/[id]`).

## Architecture & Rendering Strategy

Browser requests hit Next.js on `http://localhost:3000`. Next.js Server Components call Flask directly via `API_INTERNAL_URL` with `cache: "no-store"` for live SSR, and client requests to `/api/*` are proxied to Flask via `rewrites()` in `apps/web/next.config.ts` so session cookies stay same-origin.

| Route | Rendering | Purpose |
| :--- | :---: | :--- |
| `/` | Dynamic SSR (`ƒ`) | Featured lookbook and live product grid from PostgreSQL |
| `/catalog` | Dynamic SSR (`ƒ`) | Full active catalog with filtering, search, and sorting |
| `/products/[id]` | Dynamic SSR (`ƒ`) | Product details, stock status, OG tags, Facebook/Telegram share |
| `/invoice/[orderId]` | Dynamic SSR (`ƒ`) | DB-backed order confirmation and printable/downloadable invoice |
| `/cart` | Client (`○`) | Shopping bag management synced in `localStorage` |
| `/checkout` | Client (`○`) | Guest checkout form, shipping calculation, and KHQR payment panel |
| `/login` | Client (`○`) | Storefront customer account view |
| `/admin` | Redirect (`307`) | Temporary HTTP `307` redirect to `/admin/dashboard` |
| `/admin/login` | Client (`○`) | Administrator session sign-in |
| `/admin/dashboard` | Client (`○`) | Revenue KPIs, 7D/30D/90D sales chart, recent orders, top products, low-stock watch |
| `/admin/products` | Client (`○`) | Product table (ID, Name, Price, Stock, Status) with search and delete |
| `/admin/products/new` | Client (`○`) | Create product form with live Image URL preview |
| `/admin/products/[id]/edit` | Dynamic (`ƒ`) | Edit product record and Active/Inactive visibility |
| `/admin/orders` | Client (`○`) | Orders pipeline with status tabs, payment/date filters, and quick-action transitions |
| `/admin/orders/[id]` | Dynamic (`ƒ`) | Purchased items, shipping address, payment info, and guarded status actions |

### Database Schema (3NF)

PostgreSQL manages 11 normalized application tables via SQLAlchemy 2 and Alembic (`apps/api/migrations/`): `admin_users`, `categories` (self-referencing hierarchy), `capsules`, `products`, `product_sizes`, `customers`, `orders`, `order_items` (with snapshot fields so product deletes preserve order history), `payments`, `admin_alerts`, and `newsletter_subscribers`. See [docs/DATABASE_ERD.md](docs/DATABASE_ERD.md) for the full ERD and constraint details.

## Tech Stack

- **Frontend (`apps/web`):** Next.js `16.5.3`, React `19.3.0`, TypeScript `5`, Tailwind CSS `v4`, `qrcode.react` `4.2.0`
- **Backend (`apps/api`):** Flask `3.1+`, SQLAlchemy `2.0+`, Flask-Migrate (Alembic), Flask-CORS, `psycopg[binary]`, `bakong-khqr` `0.7+`, `python-dotenv`, `requests`, `pytest`
- **Database:** PostgreSQL `18` (local service) or PostgreSQL `16-alpine` via `docker-compose.yml`
- **Workspace Tooling:** npm scripts + `concurrently`

## Monorepo Structure

```text
EC-project/
├── apps/
│   ├── api/
│   │   ├── app/
│   │   │   ├── models/          # SQLAlchemy 3NF models (admin, admin_alert, capsule, category, customer, newsletter, order, payment, product)
│   │   │   ├── routes/          # health, products, orders, newsletter, customer_auth, admin_auth, admin_products, admin_orders, admin_alerts
│   │   │   ├── services/        # khqr.py, notifications.py, orders.py, pagination.py, phone.py, pricing.py
│   │   │   ├── config.py        # Environment-backed Flask configuration
│   │   │   ├── extensions.py    # db, migrate, cors singletons
│   │   │   ├── seed.py          # Idempotent `flask seed` CLI command
│   │   │   └── seed_data.json   # Exported catalog fixture (26 products, 12 categories, 4 capsules)
│   │   ├── migrations/          # Alembic schema revisions
│   │   ├── tests/               # pytest suite
│   │   ├── pytest.ini
│   │   ├── requirements.txt
│   │   ├── wsgi.py
│   │   └── .env.example
│   └── web/
│       ├── app/                 # App Router pages (storefront + /admin portal)
│       ├── components/          # Storefront UI, KhqrPaymentPanel, ShareButtons, components/admin/*
│       ├── context/             # CartContext, AuthContext, AdminAlertsContext
│       ├── lib/                 # api.ts, pricing.ts, validation.ts, invoiceTemplate.ts
│       ├── types/               # Shared TypeScript contracts
│       ├── next.config.ts       # /api rewrite proxy, /admin 307 redirect, unoptimized remote images
│       └── package.json
├── docs/
│   ├── DATABASE_ERD.md          # 3NF ERD and schema constraints
│   └── plans/                   # Implementation plan
├── ANTISLOP.md                  # Code, UI, copy, and verification hygiene rules
├── CONTRIBUTING.md              # Git branching and PR workflow (`development` base)
├── docker-compose.yml           # Optional PostgreSQL 16 container
├── package.json                 # Monorepo scripts
└── README.md
```

## Prerequisites

- **Node.js:** `22+` (with `npm`)
- **Python:** `3.14` (on Windows, invoke via `py`)
- **PostgreSQL:** PostgreSQL `18` running locally on port `5432` with a `clothes_shop` database, or Docker Desktop to run `npm run db:up`

## Getting Started

### 1. Install Node Dependencies

```powershell
npm install
npm run install:web
```

### 2. Set Up the Flask Virtual Environment

```powershell
py -m venv apps/api/.venv
apps\api\.venv\Scripts\pip.exe install -r apps/api/requirements.txt
```

### 3. Configure Environment Variables

Copy `apps/api/.env.example` to `apps/api/.env` and set your PostgreSQL password, `SECRET_KEY`, and admin credentials:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
```

#### Backend Environment Variables (`apps/api/.env`)

| Variable | Example / Default | Purpose |
| :--- | :--- | :--- |
| `FLASK_ENV` | `development` | Flask environment mode |
| `PORT` | `5000` | Flask server port |
| `SECRET_KEY` | `change-me-in-production-clothes-shop` | Signs Flask admin session cookies |
| `DATABASE_URL` | `postgresql+psycopg://postgres:postgres@127.0.0.1:5432/clothes_shop` | SQLAlchemy PostgreSQL connection URI |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Allowed frontend origins with credentials |
| `ADMIN_EMAIL` | `admin@clothes-shop.com` | Seeded admin login email |
| `ADMIN_PASSWORD` | `Admin123!` | Seeded admin login password |
| `ADMIN_NAME` | `Clothes Shop Admin` | Seeded admin display name |
| `BAKONG_ACCOUNT_ID` | `clothes_shop@aclb` | Merchant Bakong account ID encoded in KHQR |
| `BAKONG_MERCHANT_NAME` | `Clothes Shop` | Merchant name displayed on KHQR card |
| `BAKONG_MERCHANT_CITY` | `Phnom Penh` | Merchant city encoded in KHQR |
| `BAKONG_API_BASE_URL` | `https://api-bakong.nbc.gov.kh` | Bakong Open API base URL for live verification (also accepts `BAKONG_API_URL`) |
| `BAKONG_API_TOKEN` | _(empty in dev)_ | Bakong developer bearer token that enables live mode (also accepts `BAKONG_ACCESS_TOKEN`) |
| `KHQR_ALLOW_DEMO_CONFIRM` | `true` | Enables demo confirmation endpoint when no live token is set |
| `APP_PUBLIC_URL` | `http://localhost:3000` | Public site origin, used for order links in Telegram alerts |
| `TELEGRAM_BOT_TOKEN` | _(empty)_ | Bot token from `@BotFather` |
| `TELEGRAM_ADMIN_CHAT_IDS` | _(empty)_ | Comma-separated chat or group IDs that receive order alerts (also accepts `TELEGRAM_ADMIN_CHAT_ID`) |
| `SUPABASE_URL` | _(empty)_ | Supabase project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_PUBLISHABLE_KEY` | _(empty)_ | Publishable key (`sb_publishable_...`) sent to signed-in admins (also accepts `SUPABASE_ANON_KEY`) |
| `SUPABASE_SECRET_KEY` | _(empty)_ | Secret key (`sb_secret_...`), used only by the API server (also accepts `SUPABASE_SERVICE_ROLE_KEY`) |
| `SUPABASE_ADMIN_ALERTS_TOPIC` | _(derived from `SECRET_KEY`)_ | Optional channel name override. Use a long random value |

#### Optional Frontend Environment Variables (`apps/web/.env.local`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `API_INTERNAL_URL` | `http://127.0.0.1:5000` | Server-side Flask origin used by SSR fetches and `/api/*` rewrites |
| `NEXT_PUBLIC_SITE_URL` | _(window origin fallback)_ | Canonical public origin for Facebook/Telegram share links |

### 4. Start PostgreSQL, Run Migrations, and Seed

If using Docker:

```powershell
npm run db:up
```

If using a local PostgreSQL 18 installation, ensure the `clothes_shop` database exists and matches `DATABASE_URL` in `apps/api/.env`.

Apply Alembic migrations and run the idempotent seed script:

```powershell
Push-Location apps\api
$env:FLASK_APP = "wsgi:app"
.\.venv\Scripts\flask.exe db upgrade
.\.venv\Scripts\flask.exe seed
Pop-Location
```

`flask seed` is safe to run multiple times and populates:

- `1` default admin account
- `12` categories (parent departments and subcategories)
- `4` capsules
- `26` active products (sparse IDs `1..45`, matching `apps/web/data/products.ts`, with sequence synced)
- `107` product size rows

### 5. Run the Development Stack

```powershell
npm run dev
```

- **Storefront (Next.js SSR):** http://localhost:3000
- **Admin Portal:** http://localhost:3000/admin/login
- **Flask API Health Check:** http://127.0.0.1:5000/api/health

## Default Admin Credentials

Seeded from `apps/api/.env` (defaults from `apps/api/.env.example`):

- **Login URL:** http://localhost:3000/admin/login
- **Email:** `admin@clothes-shop.com`
- **Password:** `Admin123!`

Change `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `SECRET_KEY` before deploying to any shared or production environment.

## Bakong KHQR Payment Modes

The backend wraps `bakong-khqr` in `apps/api/app/services/khqr.py` to generate EMVCo KHQR payloads (`qr_string` starting with `000201` plus `md5` hash). The frontend renders the code with `qrcode.react` inside `KhqrPaymentPanel.tsx`.

- **Demo Mode (default for local dev/grading):** Leave `BAKONG_API_TOKEN` empty and set `KHQR_ALLOW_DEMO_CONFIRM=true`. Checkout displays the generated KHQR code alongside a confirmation button that calls `POST /api/orders/<order_code>/khqr/confirm-demo` to mark the order and payment as `paid`.
- **Live Mode:** Provide a valid `BAKONG_API_TOKEN`, keep `BAKONG_API_BASE_URL=https://api-bakong.nbc.gov.kh`, and set `KHQR_ALLOW_DEMO_CONFIRM=false`. Checkout polls `POST /api/orders/<order_code>/khqr/verify` until Bakong confirms settlement.

## Admin Order Alerts

Each new order and each confirmed KHQR payment creates one alert in the admin portal. Telegram and Supabase Realtime are both optional. Without Supabase, the portal checks for new alerts every 15 seconds while its tab is visible.

### Telegram

1. Message `@BotFather`, send `/newbot`, and copy the token into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, or add it to a private admin group and send a message there.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy the numeric `chat.id` into `TELEGRAM_ADMIN_CHAT_IDS`. Group IDs start with `-`.
4. Set `APP_PUBLIC_URL` to your public site address so each message links to its order.

Alerts contain the customer's name and phone number, so use a private chat or group. One group is faster than several chat IDs, because chats are messaged one after another.

### Supabase Realtime

1. In the Supabase dashboard, open the project's API keys.
2. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` for the Flask API. Never put the secret key in `apps/web` or in a `NEXT_PUBLIC_` variable.

Broadcast messages carry only the alert ID, event, order code, status, and time. The portal loads the rest from Flask through the admin session.

### Apply and check

1. Run the migrations against the target database: `.\.venv\Scripts\flask.exe --app wsgi db upgrade` from `apps/api`.
2. Confirm that `.\.venv\Scripts\flask.exe --app wsgi db heads` prints `9f4a2e71b3c1 (head)`.
3. On Vercel, add the same variables to the API project and redeploy.
4. Sign in to `/admin`, open **Alerts**, and press **Test Telegram**. The panel shows `Live` with Supabase, or `Auto-refresh` without it.
5. Confirm the table is private: `GET https://<ref>.supabase.co/rest/v1/admin_alerts` with the publishable key as the `apikey` header must return `[]` or a permission error.

## Available Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts Flask API (`:5000`) and Next.js (`:3000`) concurrently |
| `npm run dev:api` | Starts only the Flask development server |
| `npm run dev:web` | Starts only the Next.js development server |
| `npm run build:web` | Builds the Next.js production bundle and prints SSR/static route markers |
| `npm run lint:web` | Runs ESLint across `apps/web` |
| `npm run test:api` | Runs the Flask `pytest` suite (`apps/api/tests`) |
| `npm run db:up` | Starts the PostgreSQL container defined in `docker-compose.yml` |
| `npm run db:down` | Stops the Docker Compose stack |
| `Push-Location apps\web; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location` | Runs strict TypeScript type checking for `apps/web` |

## Contributing & Conventions

- Follow the `development` branch PR workflow in [CONTRIBUTING.md](CONTRIBUTING.md) (`main` is never modified directly).
- Follow code, UI, copy, and verification standards in [ANTISLOP.md](ANTISLOP.md).

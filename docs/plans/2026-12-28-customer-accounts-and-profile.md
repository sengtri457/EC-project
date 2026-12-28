# Full Customer Accounts and `/account` Profile Page Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the browser-only demo login with real DB-backed customer accounts, a `/account` profile and order-history dashboard, direct invoice/KHQR access for signed-in buyers, and saved Cambodia delivery address autofill at checkout.

**Architecture:** Extend the existing `customers` table with nullable `password_hash`, `registered_at`, and default Cambodia delivery address columns so guest checkout continues working with zero friction. Add a dedicated `/api/auth/*` Flask blueprint using HttpOnly session cookies (`session["customer_id"]`, isolated from `session["admin_id"]`), Origin/Referer CSRF checks, and login rate limiting. Update order authorization and order creation so signed-in buyers own their orders and can view order history, download invoices, or resume pending KHQR payments directly from `/account` without memorizing order codes or receipt tokens.

**Tech Stack:** Flask 3.1, SQLAlchemy 2, Flask-Migrate / Alembic, PostgreSQL 18.3, Werkzeug password hashing, Next.js 16.5.3 App Router, React 19, TypeScript, Tailwind CSS v4, pytest, Vitest.

---

## Key Security and E-Commerce Design Decisions

1. **Guest-to-Account Upgrade Safety (No Pre-Account-Takeover):**
   - If a shopper previously checked out as a guest (`customers.password_hash IS NULL`) and later registers with the same email:
     - If the phone digits provided at registration match the existing guest row's phone digits, the row upgrades cleanly and retains prior order history (`registered_at = existing.created_at`).
     - If the phone digits do not match, `registered_at` is set to `now`, and `GET /api/auth/orders` only returns orders with `Order.created_at >= customer.registered_at` so an unverified claimant cannot read another person's prior guest orders.
   - If `password_hash` is already set, `POST /api/auth/register` returns `409 Conflict`.
2. **Admin vs. Customer Session Isolation:**
   - Customer auth uses `session["customer_id"]`; admin auth uses `session["admin_id"]`.
   - Customer login/logout only sets/pops `customer_id` (clearing the full session only if no `admin_id` is present), so testing storefront and admin in the same browser never logs out the other role.
3. **Immutable Order Snapshots Preserved:**
   - Editing profile name, phone, or default address in `/account` updates `customers.*` only; past orders keep their immutable `orders.recipient_*` delivery snapshots.
4. **Gift and Multi-Email Checkout Support:**
   - When a signed-in customer places an order via `POST /api/orders`, `order.customer_id` links directly to the authenticated customer even if they enter a different recipient email/phone for a gift delivery, so the purchase still appears in their `/account` order history.
5. **Dual Access to Invoices and KHQR:**
   - `_has_order_access(order)` grants access if the caller is: (a) an authenticated admin, (b) the authenticated owning customer (respecting `registered_at`), or (c) holding the valid `receipt_token` (`?token=` or `X-Receipt-Token`). Guest checkout and `/orders/track` remain 100% functional.

---

### Task 1: Customer Account Schema and Alembic Migration

**Files:**
- Modify: `apps/api/app/models/customer.py`
- Create: `apps/api/migrations/versions/<rev>_add_customer_account_fields.py`
- Modify: `apps/api/tests/test_models.py`

**Step 1: Write the failing test**

Add to `apps/api/tests/test_models.py`:
```python
def test_customer_password_hashing_and_profile_serialization(app):
    customer = Customer(
        full_name="Sophea Chan",
        email="sophea@example.com",
        phone="012345678",
        telegram="@sopheachan",
        default_city_province="Phnom Penh",
        default_khan_district="Boeng Keng Kang (BKK)",
        default_sangkat_commune="Boeung Keng Kang 1",
        default_street_address="House #42, St 310",
        default_landmark="Near Brown Coffee",
    )
    db.session.add(customer)
    db.session.commit()

    assert customer.has_account is False
    assert customer.check_password("Secret123!") is False

    customer.set_password("Secret123!")
    db.session.commit()

    assert customer.has_account is True
    assert customer.check_password("Secret123!") is True
    assert customer.check_password("WrongPass!") is False

    data = customer.to_dict(include_address=True)
    assert "password_hash" not in data
    assert "passwordHash" not in data
    assert data["address"]["cityProvince"] == "Phnom Penh"
    assert data["address"]["streetAddress"] == "House #42, St 310"
```

**Step 2: Run test to verify it fails**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_models.py::test_customer_password_hashing_and_profile_serialization -v
```
Expected: FAIL (`TypeError` / missing `password_hash`, `has_account`, and `set_password` attributes).

**Step 3: Write minimal implementation**

Update `apps/api/app/models/customer.py`:
- Add nullable columns:
  - `password_hash = db.Column(db.String(255), nullable=True)`
  - `registered_at = db.Column(db.DateTime(timezone=True), nullable=True)`
  - `default_city_province = db.Column(db.String(80), nullable=True)`
  - `default_khan_district = db.Column(db.String(120), nullable=True)`
  - `default_sangkat_commune = db.Column(db.String(120), nullable=True)`
  - `default_street_address = db.Column(db.String(255), nullable=True)`
  - `default_landmark = db.Column(db.String(255), nullable=True)`
- Add `set_password(raw_password: str)` using `werkzeug.security.generate_password_hash`.
- Add `check_password(raw_password: str) -> bool` returning `False` if `not self.password_hash`, else `check_password_hash`.
- Add `@property def has_account(self) -> bool: return bool(self.password_hash)`.
- Update `to_dict(self, *, include_address: bool = False) -> dict` to never emit `password_hash`, and include `address` (with `cityProvince`, `khanDistrict`, `sangkatCommune`, `streetAddress`, `landmark`, `country: "Cambodia"`) when `include_address=True` and any address column is set.
- Generate a clean Alembic migration adding the 7 nullable columns with matching `downgrade()` drops, and apply it to the live local `clothes_shop` DB via `flask db upgrade`.

**Step 4: Run test to verify it passes**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_models.py -v
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/models/customer.py apps/api/migrations/versions apps/api/tests/test_models.py
git commit -m "feat(api): add customer password hash and saved address columns"
```

---

### Task 2: Customer Auth, Profile, and Password API Blueprint (`/api/auth/*`)

**Files:**
- Create: `apps/api/app/routes/customer_auth.py`
- Modify: `apps/api/app/__init__.py`
- Modify: `apps/api/tests/conftest.py`
- Create: `apps/api/tests/test_customer_auth_api.py`

**Step 1: Write the failing tests**

Create `apps/api/tests/test_customer_auth_api.py` covering:
1. `test_customer_register_login_me_logout_lifecycle`:
   - `GET /api/auth/me` returns `401` before login.
   - `POST /api/auth/register` validates `name` (>= 2), `email`, `password` (>= 8), `phone` (>= 8 digits) -> `400` on invalid input.
   - Valid `POST /api/auth/register` returns `201 {"user": ...}` with HttpOnly cookie set.
   - Duplicate `POST /api/auth/register` with same email returns `409`.
   - `GET /api/auth/me` returns `200 {"user": ...}` with zero password fields.
   - `POST /api/auth/logout` returns `200 {"ok": True}`; subsequent `GET /api/auth/me` returns `401`.
   - `POST /api/auth/login` with wrong password returns `401`; with valid credentials returns `200`.
2. `test_customer_guest_upgrade_protects_prior_orders`:
   - Create a guest order with `email="guest@example.com"`, `phone="012555666"`.
   - Register with `email="guest@example.com"` and mismatched phone `"099111222"`: `registered_at` is set to `now`, so prior guest order is NOT visible via `GET /api/auth/orders` (covered in Task 3).
   - Repeat with a second guest order (`email="match@example.com"`, `phone="012 777 888"`) and matching phone `"012777888"`: `registered_at` equals `existing.created_at`.
3. `test_customer_login_rate_limits_and_rejects_cross_origin`:
   - 5 failed logins -> 6th attempt returns `429`.
   - Cross-origin `Origin: https://evil.example` on `POST /api/auth/login` returns `403`.
4. `test_customer_profile_update_and_change_password`:
   - `PATCH /api/auth/profile` updates `name`, `phone`, `telegram`, and default Cambodia address; requires `khanDistrict` when `cityProvince == "Phnom Penh"` and `streetAddress` is set (`400` if missing).
   - `POST /api/auth/change-password` rejects wrong `currentPassword` (`401`), short `newPassword` (`400`), and updates hash when valid (`200`), allowing login with the new password.
5. `test_customer_session_isolated_from_admin_session`:
   - Log in as admin, then register/login as customer; both `/api/admin/me` and `/api/auth/me` return `200`.
   - Call `POST /api/auth/logout`; `/api/auth/me` returns `401` while `/api/admin/me` still returns `200`.

**Step 2: Run test to verify it fails**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_customer_auth_api.py -v
```
Expected: FAIL (`404` because `/api/auth/*` blueprint does not exist yet).

**Step 3: Write minimal implementation**

Create `apps/api/app/routes/customer_auth.py` with blueprint `customer_auth_bp = Blueprint("customer_auth", __name__, url_prefix="/api/auth")`:
- Reuse Origin/Referer validation logic (`CORS_ORIGINS` allowlist) for unsafe methods.
- Maintain separate `_CUSTOMER_LOGIN_ATTEMPTS` dict (5 failures / 900s per `(remote_addr, email)`), cleared in `apps/api/tests/conftest.py`.
- Implement `@customer_required` decorator reading `session.get("customer_id")`, verifying `customer is not None and customer.has_account`, and setting `g.customer = customer`.
- Implement endpoints:
  - `POST /api/auth/register`
  - `POST /api/auth/login` (do NOT call `session.clear()` when `admin_id` is in session; only set `session["customer_id"] = customer.id`)
  - `POST /api/auth/logout` (pop `"customer_id"`; only call `session.clear()` if `"admin_id"` is not in session)
  - `GET /api/auth/me`
  - `PATCH /api/auth/profile`
  - `POST /api/auth/change-password`
- Register `customer_auth_bp` in `apps/api/app/__init__.py`.

**Step 4: Run test to verify it passes**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_customer_auth_api.py -v
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/routes/customer_auth.py apps/api/app/__init__.py apps/api/tests/conftest.py apps/api/tests/test_customer_auth_api.py
git commit -m "feat(api): add customer auth, profile, and password endpoints"
```

---

### Task 3: Customer Order History API and Authenticated Order Ownership

**Files:**
- Modify: `apps/api/app/routes/customer_auth.py`
- Modify: `apps/api/app/routes/orders.py`
- Modify: `apps/api/app/services/orders.py`
- Modify: `apps/api/tests/test_customer_auth_api.py`
- Modify: `apps/api/tests/test_orders_api.py`

**Step 1: Write the failing tests**

Add to `apps/api/tests/test_customer_auth_api.py`:
- `test_customer_order_history_pagination_status_and_summary`:
  - Register customer, place 3 orders (2 KHQR, 1 COD), mark 1 delivered via admin.
  - `GET /api/auth/orders?page=1&per_page=2` returns `200`, `total == 3`, `pages == 2`, `len(orders) == 2`, includes `receiptToken` on each order, and returns accurate `summary: {"total": 3, "pendingPayment": 1, "active": 1, "delivered": 1}`.
  - `GET /api/auth/orders?status=pending_payment` filters to pending KHQR orders only.
  - Unauthenticated `GET /api/auth/orders` returns `401`.
- `test_customer_order_ownership_and_snapshot_isolation`:
  - Signed-in customer places an order with a different recipient email (gift delivery); it still appears in their `GET /api/auth/orders`.
  - Owning customer can call `GET /api/orders/<code>` without `?token=` (`200`).
  - A second signed-in customer receives `403` on the first customer's order without `?token=`.
  - Updating profile name/phone/address via `PATCH /api/auth/profile` does not alter `order["customer"]` snapshot on the existing order.
  - Guest upgrade with mismatched phone hides prior guest order from `GET /api/auth/orders` and returns `403` without `?token=`.

**Step 2: Run test to verify it fails**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests\test_customer_auth_api.py -v
```
Expected: FAIL (`404` on `/api/auth/orders`, `403` when owning customer reads `/api/orders/<code>` without `?token=`).

**Step 3: Write minimal implementation**

- In `apps/api/app/services/orders.py`:
  - Update `create_order(payload: dict, config: dict, *, authenticated_customer: Customer | None = None) -> dict` to use `authenticated_customer` directly when provided instead of calling `_upsert_customer(customer_data)`.
- In `apps/api/app/routes/orders.py`:
  - Add helper `_get_authenticated_customer()` returning `Customer | None` from `session.get("customer_id")` (only if `has_account` is True).
  - Pass `authenticated_customer=_get_authenticated_customer()` in `POST /api/orders`.
  - Update `_has_order_access(order)` to also grant access when `customer is not None and customer.id == order.customer_id and (customer.registered_at is None or order.created_at >= customer.registered_at)`.
- In `apps/api/app/routes/customer_auth.py`:
  - Add `GET /api/auth/orders` (`@customer_required`):
    - Call `expire_stale_khqr_orders()`.
    - Base query: `Order.customer_id == g.customer.id`, plus `Order.created_at >= g.customer.registered_at` when `registered_at` is set.
    - Compute `summary` counts across the customer's visible orders (`total`, `pendingPayment`, `active` for `paid`/`processing`/`shipped`, `delivered`).
    - Apply optional `status` filter (reject invalid status with `400`).
    - Order by `Order.created_at.desc(), Order.id.desc()` and paginate with `paginate_query(query, request.args)`.
    - Return `{"orders": [o.to_dict(include_receipt_token=True) for o in orders], "summary": summary, **meta}`, `200`.

**Step 4: Run tests to verify they pass**

Run:
```powershell
apps\api\.venv\Scripts\pytest.exe apps\api\tests -v
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/api/app/routes/customer_auth.py apps/api/app/routes/orders.py apps/api/app/services/orders.py apps/api/tests/test_customer_auth_api.py apps/api/tests/test_orders_api.py
git commit -m "feat(api): add customer order history and session-based receipt access"
```

---

### Task 4: Frontend Auth Client, Real `AuthContext`, and Real `/login` Page

**Files:**
- Modify: `apps/web/types/index.ts`
- Modify: `apps/web/lib/api.ts`
- Modify: `apps/web/context/AuthContext.tsx`
- Modify: `apps/web/app/login/page.tsx`
- Modify: `apps/web/app/checkout/page.tsx`
- Create: `apps/web/lib/__tests__/customerAuthFlow.test.ts`

**Step 1: Write the failing test**

Create `apps/web/lib/__tests__/customerAuthFlow.test.ts`:
```typescript
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

describe("customer auth flow wiring", () => {
  it("hydrates AuthContext from backend /api/auth helpers instead of mock localStorage auth", () => {
    const ctx = readWeb("context/AuthContext.tsx");
    expect(ctx).toContain("customerMe");
    expect(ctx).toContain("customerLogin");
    expect(ctx).toContain("customerRegister");
    expect(ctx).not.toContain('setStorageItem(AUTH_USER_KEY');
  });

  it("wires /login to real registration with phone and links to /orders/track", () => {
    const login = readWeb("app/login/page.tsx");
    expect(login).toContain('href="/orders/track"');
    expect(login).toContain("register");
    expect(login).toContain("phone");
    expect(login).not.toContain("Local Demo Checkout Profiles");
  });
});
```

**Step 2: Run test to verify it fails**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run customerAuthFlow; Pop-Location
```
Expected: FAIL.

**Step 3: Write minimal implementation**

- `apps/web/types/index.ts`: add `CustomerRegisterPayload`, `CustomerProfilePayload`, `CustomerOrdersSummary`, `CustomerOrdersResponse`; update `User.id` to accept `number | string`.
- `apps/web/lib/api.ts`: add `customerRegister`, `customerLogin`, `customerLogout`, `customerMe`, `customerUpdateProfile`, `customerChangePassword`, and `customerGetOrders`.
- `apps/web/context/AuthContext.tsx`:
  - Hydrate `user` from `customerMe()` on mount (clearing stale `clothes_auth_user` localStorage key once).
  - Expose `login(email, password)`, `register(payload)`, `logout()`, `refreshUser()`, and `updateProfile(payload)`.
  - Export `SAMPLE_CHECKOUT_ADDRESSES` strictly as optional address autofill presets on `/checkout` (without mutating auth state).
- `apps/web/app/login/page.tsx`:
  - Real **Sign In** (email + password) and **Create Account** (full name + phone + email + password >= 8 chars) forms with explicit `<label htmlFor>`, inline API error alerts (`role="alert"`), 44px touch targets, and redirect to `?redirect=...` or `/account`.
  - Keep *"Track an Existing Order"* (`/orders/track`) and *"Continue as Guest"* links.
- `apps/web/app/checkout/page.tsx`:
  - Auto-prefill empty delivery fields when `user` is signed in, plus keep a 1-click **"Fill from Saved Profile"** button and optional sample address autofill buttons (without faking authentication).

**Step 4: Run tests and typecheck**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run customerAuthFlow; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/web/types/index.ts apps/web/lib/api.ts apps/web/context/AuthContext.tsx apps/web/app/login/page.tsx apps/web/app/checkout/page.tsx apps/web/lib/__tests__/customerAuthFlow.test.ts
git commit -m "feat(web): wire customer auth context and login page to backend sessions"
```

---

### Task 5: `/account` Profile, Saved Address, and Order History Dashboard

**Files:**
- Create: `apps/web/app/account/page.tsx`
- Create: `apps/web/app/account/loading.tsx`
- Modify: `apps/web/components/Header.tsx`
- Modify: `apps/web/components/Footer.tsx`
- Modify: `apps/web/lib/__tests__/customerAuthFlow.test.ts`

**Step 1: Write the failing test**

Extend `apps/web/lib/__tests__/customerAuthFlow.test.ts`:
```typescript
  it("provides /account dashboard with order history and invoice actions", () => {
    const account = readWeb("app/account/page.tsx");
    expect(account).toContain("customerGetOrders");
    expect(account).toContain("downloadInvoice");
    expect(account).toContain("customerUpdateProfile");
    expect(account).toContain("customerChangePassword");

    expect(readWeb("components/Header.tsx")).toContain('href="/account"');
    expect(readWeb("components/Footer.tsx")).toContain('href="/account"');
  });
```

**Step 2: Run test to verify it fails**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run customerAuthFlow; Pop-Location
```
Expected: FAIL (`/account/page.tsx` does not exist yet).

**Step 3: Write minimal implementation**

- Create `apps/web/app/account/loading.tsx` using `animate-pulse bg-surface` skeleton matching the header, summary cards, and order list layout.
- Create `apps/web/app/account/page.tsx`:
  - Redirects unauthenticated visitors to `/login?redirect=/account` after `isLoaded`.
  - Top bar: initials avatar, full name, email, phone, **Sign Out** button (`min-h-[44px]`).
  - Summary row using real DB counts (`Total Orders`, `Pending Payment`, `In Progress`, `Delivered`).
  - Accessible tabs (`role="tablist"`):
    1. **Orders (default):**
       - Filter chips (`All`, `Pending Payment`, `Paid`, `Processing`, `Shipped`, `Delivered`, `Cancelled`).
       - Explicit loading skeleton, empty state (*"No orders yet"* + link to `/catalog`), and error banner with **Retry**.
       - Each order card shows: Order ID, placed date, tracking number, status & payment badges, item rows (with size and quantity), shipping destination, total (USD + KHR), and actions: **Complete KHQR Payment** (when pending KHQR), **View Invoice**, and **Download Invoice (.html)** (`downloadInvoice(order)`).
       - Pagination buttons (`Previous` / `Next`) when `pages > 1`.
    2. **Profile & Security:**
       - Editable Profile and Default Cambodia Delivery Address form (`name`, `phone`, `telegram`, `cityProvince`, Phnom Penh `khanDistrict` select or district input, `sangkatCommune`, `streetAddress`, `landmark`) with inline validation and `role="status"` saved confirmation.
       - Change Password form (`currentPassword`, `newPassword`, `confirmPassword`) with validation and confirmation.
- Update `apps/web/components/Header.tsx` (desktop + mobile drawer) so signed-in users link directly to `/account`.
- Update `apps/web/components/Footer.tsx` Column 2 links to **My Account & Order History** (`/account`) and **Track Guest Order** (`/orders/track`).

**Step 4: Run tests, typecheck, and scoped lint**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run; .\node_modules\.bin\tsc.cmd --noEmit; .\node_modules\.bin\eslint.cmd app/account/page.tsx app/account/loading.tsx app/login/page.tsx app/checkout/page.tsx context/AuthContext.tsx components/Header.tsx components/Footer.tsx lib/api.ts types/index.ts lib/__tests__/customerAuthFlow.test.ts; Pop-Location
```
Expected: PASS with 0 errors.

**Step 5: Commit**

```powershell
git add apps/web/app/account apps/web/components/Header.tsx apps/web/components/Footer.tsx apps/web/lib/__tests__/customerAuthFlow.test.ts
git commit -m "feat(web): add customer account profile and order history page"
```

---

### Task 6: Full Verification (SQLite, PostgreSQL 18.3 Parity, Web Build) and PR to `development`

**Step 1: Verify live migration head**

Run:
```powershell
apps\api\.venv\Scripts\python.exe -c "import os; from dotenv import load_dotenv; load_dotenv('apps/api/.env'); from flask_migrate import current; from app import create_app; app=create_app(); app.app_context().push(); current()"
```
Expected: points to the new customer account migration head.

**Step 2: Run backend tests on SQLite and throwaway PostgreSQL 18.3 (`clothes_shop_test`)**

- Run `apps\api\.venv\Scripts\pytest.exe apps\api\tests -v` on default SQLite.
- Create throwaway DB `clothes_shop_test` (never `clothes_shop`), run `pytest` with `TEST_DATABASE_URL` pointing to `clothes_shop_test`, and drop `clothes_shop_test` immediately afterward.

**Step 3: Run frontend build and anti-slop audit**

Run:
```powershell
Push-Location apps\web; npm run test; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
npm run build:web
```
Confirm zero em dashes (`\u2014`) and zero spaced double hyphens in new/edited files, commits, and PR description.

**Step 4: Push and open PR to `development`**

```powershell
git push -u origin feat/customer-accounts-and-profile
gh pr create --base development --head feat/customer-accounts-and-profile --title "feat(api,web): add real customer accounts and /account profile page" --body-file "<scratch_pr_body.md>"
```
Expected: PR created targeting `development` (`main` untouched, PR not merged or approved).

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-12-28-customer-accounts-and-profile.md`. Two execution options:

1. **Subagent-Driven (this session):** Dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Parallel Session (separate):** Open a new session with `executing-plans`, batch execution with checkpoints.

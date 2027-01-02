# Admin Portal UI Migration, Dashboard Overview & Orders Pipeline Controls Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Migrate `/admin` to a dedicated portal shell modeled on `ecommerce-MA-admin-portal` and add two backend-backed operational features: a Dashboard Overview (`/admin/dashboard`) and Quick Order Pipeline Controls on `/admin/orders` and `/admin/orders/[id]`.

**Architecture:** Zero new database tables or Alembic migrations. Flask adds `GET /api/admin/analytics/dashboard` aggregating the existing 11-table schema and extends `GET /api/admin/orders` with `payment_method`, `date_from`, `date_to` filters plus `statusCounts`. Next.js isolates `/admin/*` from the public storefront chrome via `StorefrontShell`, renders a collapsible dark obsidian (`#0E0E12`) sidebar and sticky topbar with terracotta (`#944434`) accents, and provides an accessible SVG sales trajectory chart, KPI cards, recent orders, top products, low-stock items, status filter tabs, and guarded quick-action buttons.

**Tech Stack:** Flask 3.1+, SQLAlchemy 2.0+, PostgreSQL / SQLite (pytest), Next.js 16.5.3 (App Router), React 19.3.0, TypeScript 5, Tailwind CSS v4, Vitest.

---

## Design Read

Reading this as: Operational e-commerce admin portal for ClothesDev store administrators, in the `ecommerce-MA-admin-portal` visual language (dark obsidian `#0E0E12` sidebar and hero banner, terracotta `#944434` / hover `#7E3729` accent, `#F8F9FA` workspace canvas, `#FFFFFF` `rounded-2xl` cards with `border-neutral-200/80`, sans/mono hierarchy), dial `ENERGY 1 / RHYTHM 1 / MOTION 1`. Applies strictly inside `/admin/*`; the public storefront remains untouched.

## Decision Log

| Decision | Alternatives Considered | Why Chosen |
| --- | --- | --- |
| Full reference portal shell inside `/admin/*` only | Hybrid editorial tokens; in-place top-bar restyle | Matches owner selection; isolates admin workflow from storefront chrome without disturbing public storefront branding |
| Zero new database tables or migrations | Dedicated analytics rollups or audit tables | Existing 11 tables already capture orders, payments, order items, products, sizes, and alerts |
| Custom accessible SVG sales chart | Adding Recharts / Chart.js / ECharts | Zero new npm dependencies, avoids React 19 peer conflicts, keeps Next.js builds fast, supports keyboard focus readout and screen-reader table |
| Fixed `UTC+7` (`Asia/Phnom_Penh`) bucketing | `ZoneInfo("Asia/Phnom_Penh")` | Cambodia has no DST; fixed offset works identically on Windows Python without `tzdata`, Linux, SQLite tests, and PostgreSQL |
| `statusCounts` at top level of `/api/admin/orders` | Adding fields inside `summary` | Preserves existing API contract tested by `test_admin_orders_summary_separates_paid_revenue_from_unpaid_cod` |
| Keep `AdminAlertsProvider`, `AdminAlertsPanel`, `AdminAlertToast` wired in `AdminGuard.tsx` | Moving alerts out of `AdminGuard` | Keeps live Supabase Realtime / polling alerts intact and satisfies `adminAlerts.test.ts` |

## Scope & Explicit Non-Goals

- **Included:** Dedicated admin shell, `/admin/dashboard` (hero, 4 KPIs, 7D/30D/90D sales chart, recent orders, top products, low-stock card), upgraded `/admin/orders` (status tabs with counts, payment method and date filters, one-click next-status actions with Cancel confirmation) and `/admin/orders/[id]`, upgraded `/admin/products`, `/new`, `/[id]/edit`, and `/admin/login`.
- **Excluded:** Dispatch/fleet map, couriers, refunds queue, promotions, banners, reviews, color-hex variants, categories/capsules CRUD page, customers directory, payments ledger page, command palette, CSV export, multi-role RBAC.

## Implementation Steps

1. Branch `feat/admin-portal-ui-dashboard-orders` from `development` and commit this plan document.
2. Backend analytics blueprint (`apps/api/app/routes/admin_analytics.py`), registration in `apps/api/app/__init__.py`, tests in `apps/api/tests/test_admin_analytics_api.py`.
3. Backend admin orders filters (`payment_method`, `date_from`, `date_to`) and `statusCounts` in `apps/api/app/routes/admin_orders.py`, tests in `apps/api/tests/test_admin_orders_api.py`.
4. Frontend contracts (`apps/web/types/index.ts`), API client (`apps/web/lib/api.ts`), order pipeline helpers (`apps/web/lib/adminOrders.ts`) and unit tests.
5. Dedicated admin shell (`StorefrontShell.tsx`, `AdminSidebar.tsx`, `AdminTopbar.tsx`, `AdminStatCard.tsx`, `AdminStatusBadge.tsx`, `AdminConfirmDialog.tsx`, updated `AdminGuard.tsx`, `AdminAlertsPanel.tsx`, `AdminAlertToast.tsx`, `AdminPagination.tsx`, `admin/login/page.tsx`, `/admin` redirect to `/admin/dashboard`).
6. Admin Dashboard overview page (`apps/web/app/admin/dashboard/page.tsx`) and widgets (`DashboardHero.tsx`, `SalesTrajectoryChart.tsx`, `RecentOrdersCard.tsx`, `TopProductsCard.tsx`, `LowStockCard.tsx`).
7. Upgraded Orders Pipeline (`OrderQuickActions.tsx`, `apps/web/app/admin/orders/page.tsx`, `apps/web/app/admin/orders/[id]/page.tsx`).
8. Upgraded Products UI (`apps/web/app/admin/products/page.tsx`, `AdminProductTable.tsx`, `AdminProductForm.tsx`, `new/page.tsx`, `[id]/edit/page.tsx`).
9. Wiring tests (`apps/web/lib/__tests__/adminPortal.test.ts`), `README.md` update, full automated verification (`npm run test:api`, Vitest, `tsc --noEmit`, ESLint, `npm run build:web`), em-dash audit, and live browser E2E check.
10. Push feature branch and open PR targeting `development` (never touch `main`).

# Technical SEO Hardening Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Close all high-impact technical SEO, crawlability, structured-data, canonicalization, and private-route indexing gaps on the Next.js 16.5.3 SSR storefront without altering business logic or database schema.

**Architecture:** Centralize site-origin normalization, XSS-safe JSON-LD serialization, and Schema.org builders in `apps/web/lib/seo.ts`. Expose dynamic crawl discovery via Next.js App Router metadata routes (`app/robots.ts`, `app/sitemap.ts`), enrich root/home/catalog/product metadata with `metadataBase`, canonicals, OpenGraph, and Twitter cards, wrap client-only private routes in thin server `layout.tsx` files declaring `robots: { index: false, follow: false }`, and add baseline security/SEO response headers in `next.config.ts`.

**Tech Stack:** Next.js 16.5.3 App Router Metadata API, React 19, TypeScript, Schema.org JSON-LD (`Organization`, `WebSite`, `Product`, `Offer`, `BreadcrumbList`), Vitest.

---

## Current Baseline Audit Summary

| Dimension | Current State | Priority Gap |
| --- | --- | --- |
| Rendering (SSR) | Public routes (`/`, `/catalog`, `/products/[id]`) use `force-dynamic` Server Components | Strong baseline |
| Crawlability | No `robots.txt` or `sitemap.xml` | **Critical**: Add `app/robots.ts` and dynamic `app/sitemap.ts` |
| Structured Data | Zero `application/ld+json` markup | **High**: Add `Organization`, `WebSite` (with `SearchAction`), `Product` + `Offer`, and `BreadcrumbList` |
| Canonicals & Social Cards | No `metadataBase`, no `alternates.canonical`, no `twitter` card metadata; `/catalog` uses static metadata even on `?q=` / `?sort=` | **High**: Add `metadataBase`, dynamic canonicals, `noindex, follow` on internal search results, and Twitter/OG defaults |
| Index Hygiene | Only `/admin` declares `noindex, nofollow`; `/cart`, `/checkout`, `/login`, `/account`, `/orders/track`, and `/invoice/[orderId]` do not | **High**: Add `noindex, nofollow` across all private/utility routes |
| HTTP Security Headers | No `X-Content-Type-Options`, `Referrer-Policy`, or `X-Frame-Options` headers in `next.config.ts` | **Medium**: Add baseline headers |

**Scope guardrails (per `/seo` skill standards):**
- Do NOT add deprecated `HowTo` schema.
- Do NOT add `FAQPage` schema (restricted to government/healthcare rich results since Aug 2023).
- Measure performance using Core Web Vitals with **INP** (not FID) when real field telemetry exists; never report unmeasured scores.
- Keep `images.unoptimized: true` rationale documented in `apps/web/next.config.ts`.

---

### Task 1: Shared SEO Utility and XSS-Safe JSON-LD Builders

**Files:**
- Create: `apps/web/lib/seo.ts`
- Create: `apps/web/lib/__tests__/seo.test.ts`

**Step 1: Write the failing test**

Create `apps/web/lib/__tests__/seo.test.ts`:
```typescript
import { describe, expect, it } from "vitest";
import {
  buildBreadcrumbJsonLd,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildWebSiteJsonLd,
  getSiteOrigin,
  serializeJsonLd,
  toAbsoluteUrl,
} from "../seo";
import type { Product } from "@/types";

const sampleProduct: Product = {
  id: 3,
  title: "Thermal Long Sleeve",
  description: "Heavyweight waffle cotton long sleeve.",
  price: 95,
  stock: 12,
  thumbnail: "/collection/ctrl-sweater.webp",
  category: "Sweater",
  audience: "unisex",
  department: "clothes",
  subcategory: "sweater",
  fabric: "Organic Cotton",
};

describe("seo helpers", () => {
  it("normalizes site origin and builds absolute URLs", () => {
    const origin = getSiteOrigin();
    expect(origin.endsWith("/")).toBe(false);
    expect(toAbsoluteUrl("/products/3")).toBe(`${origin}/products/3`);
    expect(toAbsoluteUrl("https://cdn.example.com/a.webp")).toBe(
      "https://cdn.example.com/a.webp"
    );
  });

  it("escapes closing script characters in serialized JSON-LD", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<script>");
    expect(out).toContain("\\u003c/script>");
  });

  it("builds valid Organization, WebSite, Product, and BreadcrumbList schema", () => {
    const org = buildOrganizationJsonLd();
    expect(org["@type"]).toBe("Organization");
    expect(org.name).toBe("Clothes™ Cambodia");

    const site = buildWebSiteJsonLd();
    expect(site["@type"]).toBe("WebSite");
    expect(site.potentialAction["@type"]).toBe("SearchAction");

    const prod = buildProductJsonLd(sampleProduct);
    expect(prod["@type"]).toBe("Product");
    expect(prod.sku).toBe("CLO-0003");
    expect(prod.offers.price).toBe("95.00");
    expect(prod.offers.priceCurrency).toBe("USD");
    expect(prod.offers.availability).toBe("https://schema.org/InStock");

    const outOfStock = buildProductJsonLd({ ...sampleProduct, stock: 0 });
    expect(outOfStock.offers.availability).toBe("https://schema.org/OutOfStock");

    const crumbs = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Catalog", path: "/catalog" },
    ]);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[0].position).toBe(1);
  });
});
```

**Step 2: Run test to verify it fails**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run seo; Pop-Location
```
Expected: FAIL (`Cannot find module '../seo'`).

**Step 3: Write minimal implementation**

Create `apps/web/lib/seo.ts`:
```typescript
import type { Product } from "@/types";

export const SITE_NAME = "Clothes™ Cambodia";
export const SITE_DEFAULT_TITLE =
  "Clothes™ Accessible Conscious Luxury | Minimalism in Everyday Wear";
export const SITE_DEFAULT_DESCRIPTION =
  "Curated wardrobe essentials crafted from breathable sustainable fabrics for everyday wear, with Phnom Penh express delivery and Bakong KHQR checkout.";

export function getSiteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
}

export function toAbsoluteUrl(pathOrUrl: string): string {
  if (
    pathOrUrl.startsWith("http://") ||
    pathOrUrl.startsWith("https://")
  ) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${getSiteOrigin()}${normalized}`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildOrganizationJsonLd() {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: origin,
    logo: toAbsoluteUrl("/images/logoDevs.png"),
    email: "concierge@clothesbrand.com",
    telephone: "+85512345678",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Boeng Keng Kang 1 (BKK1)",
      addressLocality: "Phnom Penh",
      addressCountry: "KH",
    },
    sameAs: ["https://t.me/clothescambodia"],
  };
}

export function buildWebSiteJsonLd() {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: origin,
    potentialAction: {
      "@type": "SearchAction",
      target: `${origin}/catalog?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildProductJsonLd(product: Product) {
  const url = toAbsoluteUrl(`/products/${product.id}`);
  const sku = `CLO-${String(product.id).padStart(4, "0")}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description,
    image: [toAbsoluteUrl(product.thumbnail)],
    sku,
    category: product.category || undefined,
    material: product.fabric || undefined,
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "USD",
      price: Number(product.price).toFixed(2),
      availability:
        product.stock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: {
        "@type": "Organization",
        name: SITE_NAME,
      },
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(item.path),
    })),
  };
}
```

**Step 4: Run test to verify it passes**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run seo; Pop-Location
```
Expected: PASS (3/3 tests).

**Step 5: Commit**

```powershell
git add apps/web/lib/seo.ts apps/web/lib/__tests__/seo.test.ts
git commit -m "feat(web): add SEO metadata helpers and JSON-LD builders"
```

---

### Task 2: Dynamic `robots.txt` and DB-Backed `sitemap.xml`

**Files:**
- Create: `apps/web/app/robots.ts`
- Create: `apps/web/app/sitemap.ts`
- Modify: `apps/web/lib/__tests__/seo.test.ts`

**Step 1: Write the failing test**

Extend `apps/web/lib/__tests__/seo.test.ts`:
```typescript
import robots from "../../app/robots";
import sitemap from "../../app/sitemap";

describe("crawl discovery routes", () => {
  it("disallows private routes and advertises sitemap in robots.txt", () => {
    const config = robots();
    expect(config.sitemap).toMatch(/\/sitemap\.xml$/);
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rules.disallow).toEqual(
      expect.arrayContaining([
        "/admin",
        "/api",
        "/cart",
        "/checkout",
        "/invoice",
        "/account",
        "/login",
        "/orders",
      ])
    );
  });

  it("includes static storefront routes even when API is offline", async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/catalog"))).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run seo; Pop-Location
```
Expected: FAIL (`Cannot find module '../../app/robots'`).

**Step 3: Write minimal implementation**

Create `apps/web/app/robots.ts`:
```typescript
import type { MetadataRoute } from "next";
import { getSiteOrigin } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/catalog", "/products/"],
        disallow: [
          "/admin",
          "/api",
          "/cart",
          "/checkout",
          "/invoice",
          "/account",
          "/login",
          "/orders",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
```

Create `apps/web/app/sitemap.ts`:
```typescript
import type { MetadataRoute } from "next";
import { serverGetProducts } from "@/lib/api";
import { getSiteOrigin } from "@/lib/seo";

export const dynamic = "force-dynamic";

const CATEGORY_PATHS = [
  "/catalog?audience=men",
  "/catalog?audience=women",
  "/catalog?audience=unisex",
  "/catalog?dept=clothes",
  "/catalog?dept=shoes",
  "/catalog?dept=accessories",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: origin,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/catalog`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...CATEGORY_PATHS.map((path) => ({
      url: `${origin}${path}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];

  try {
    const products = await serverGetProducts();
    const productEntries: MetadataRoute.Sitemap = products.map((product) => ({
      url: `${origin}/products/${product.id}`,
      lastModified: product.updatedAt ? new Date(product.updatedAt) : now,
      changeFrequency: "weekly",
      priority: 0.8,
    }));
    return [...staticEntries, ...productEntries];
  } catch {
    return staticEntries;
  }
}
```

**Step 4: Run test to verify it passes**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\vitest.cmd run seo; Pop-Location
```
Expected: PASS.

**Step 5: Commit**

```powershell
git add apps/web/app/robots.ts apps/web/app/sitemap.ts apps/web/lib/__tests__/seo.test.ts
git commit -m "feat(web): add dynamic robots.txt and sitemap.xml routes"
```

---

### Task 3: Root `metadataBase`, Social Cards, Dynamic Catalog Canonicals, and SSR JSON-LD

**Files:**
- Modify: `apps/web/app/layout.tsx`
- Modify: `apps/web/app/page.tsx`
- Modify: `apps/web/app/catalog/page.tsx`
- Modify: `apps/web/app/products/[id]/page.tsx`

**Step 1: Update `apps/web/app/layout.tsx`**
- Add `metadataBase: new URL(getSiteOrigin())`.
- Set `title: { default: SITE_DEFAULT_TITLE, template: "%s | Clothes™ Cambodia" }`.
- Set default `openGraph` (`type: "website"`, `siteName: SITE_NAME`, `locale: "en_US"`, `images: ["/images/logoDevs.png"]`).
- Set default `twitter: { card: "summary_large_image", title: SITE_DEFAULT_TITLE, description: SITE_DEFAULT_DESCRIPTION }`.

**Step 2: Update `apps/web/app/page.tsx`**
- Export explicit `metadata: Metadata` with `alternates: { canonical: "/" }`.
- Render SSR `<script type="application/ld+json">` tags inside the returned container for `buildOrganizationJsonLd()` and `buildWebSiteJsonLd()`, using `serializeJsonLd(...)`.

**Step 3: Update `apps/web/app/catalog/page.tsx`**
- Replace static `export const metadata` with `export async function generateMetadata({ searchParams })`:
  - Build a clean title reflecting active `audience`, `dept`, or `subcategory` (e.g. `"Men's Shoes Catalog"`).
  - Normalize `alternates.canonical` to `/catalog` plus only canonical taxonomy params (`audience`, `dept`, `subcategory`), stripping `sort` and `q`.
  - When `q` (search query) is present, return `robots: { index: false, follow: true }` so internal search result pages are not indexed.
- Render SSR `BreadcrumbList` JSON-LD (`Home -> Store Catalog`).

**Step 4: Update `apps/web/app/products/[id]/page.tsx`**
- Enhance `generateMetadata()` to include:
  - `alternates: { canonical: \`/products/${product.id}\` }`
  - `twitter: { card: "summary_large_image", title, description, images: [ogImage] }`
  - `robots: { index: true, follow: true }`
  - Return `robots: { index: false, follow: false }` for missing/invalid product IDs.
- Render SSR `Product` and `BreadcrumbList` JSON-LD `<script type="application/ld+json">` tags using `buildProductJsonLd(product)`, `buildBreadcrumbJsonLd(...)`, and `serializeJsonLd(...)`.

**Step 5: Verify types and commit**

Run:
```powershell
Push-Location apps\web; .\node_modules\.bin\tsc.cmd --noEmit; Pop-Location
```
Expected: exit 0.

Commit:
```powershell
git add apps/web/app/layout.tsx apps/web/app/page.tsx apps/web/app/catalog/page.tsx apps/web/app/products
git commit -m "feat(web): add metadataBase, canonicals, twitter cards, and SSR JSON-LD"
```

---

### Task 4: Private Route `noindex, nofollow` Layouts and Baseline Security Headers

**Files:**
- Create: `apps/web/app/cart/layout.tsx`
- Create: `apps/web/app/checkout/layout.tsx`
- Create: `apps/web/app/login/layout.tsx`
- Create: `apps/web/app/account/layout.tsx`
- Create: `apps/web/app/orders/track/layout.tsx`
- Modify: `apps/web/app/invoice/[orderId]/page.tsx`
- Modify: `apps/web/next.config.ts`

**Step 1: Add thin server `layout.tsx` metadata wrappers**

Each private Client Component route gets a minimal layout exporting `metadata`:
```typescript
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "<Page Title>",
  robots: {
    index: false,
    follow: false,
  },
};

export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
```
Titles:
- `cart/layout.tsx`: `"Shopping Bag"`
- `checkout/layout.tsx`: `"Checkout"`
- `login/layout.tsx`: `"Sign In"`
- `account/layout.tsx`: `"My Account"`
- `orders/track/layout.tsx`: `"Track Order"`

**Step 2: Add `noindex, nofollow` metadata to `apps/web/app/invoice/[orderId]/page.tsx`**
```typescript
export const metadata: Metadata = {
  title: "Order Invoice",
  robots: {
    index: false,
    follow: false,
  },
};
```

**Step 3: Add baseline HTTP headers in `apps/web/next.config.ts`**
```typescript
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
```

**Step 4: Commit**

```powershell
git add apps/web/app/cart/layout.tsx apps/web/app/checkout/layout.tsx apps/web/app/login/layout.tsx apps/web/app/account/layout.tsx apps/web/app/orders/track/layout.tsx apps/web/app/invoice apps/web/next.config.ts
git commit -m "chore(web): add noindex on private routes and baseline security headers"
```

---

### Task 5: Automated SEO Hygiene Assertions, Build Check, and Live Demo Verification

**Files:**
- Modify: `apps/web/lib/__tests__/seo.test.ts`

**Step 1: Add static SEO hygiene assertions to `apps/web/lib/__tests__/seo.test.ts`**
- Verify every private route layout (`cart`, `checkout`, `login`, `account`, `orders/track`, `admin`) and `invoice/[orderId]/page.tsx` contains `index: false` and `follow: false`.
- Verify `app/page.tsx`, `app/catalog/page.tsx`, and `app/products/[id]/page.tsx` render `application/ld+json`.
- Verify `app/layout.tsx` sets `metadataBase`.

**Step 2: Run full frontend verification suite**

Run:
```powershell
Push-Location apps\web; npm run test; if ($LASTEXITCODE -eq 0) { .\node_modules\.bin\tsc.cmd --noEmit }; if ($LASTEXITCODE -eq 0) { .\node_modules\.bin\eslint.cmd lib/seo.ts lib/__tests__/seo.test.ts app/robots.ts app/sitemap.ts app/layout.tsx app/page.tsx app/catalog/page.tsx app/products/[id]/page.tsx app/cart/layout.tsx app/checkout/layout.tsx app/login/layout.tsx app/account/layout.tsx app/orders/track/layout.tsx app/invoice/[orderId]/page.tsx next.config.ts }; Pop-Location
npm run build:web
```
Expected: All Vitest tests, `tsc --noEmit`, `eslint`, and `next build` exit `0`.

**Step 3: Live SSR smoke check (when servers are running)**
- `http://localhost:3000/robots.txt` shows `Disallow:` for private paths and `Sitemap:` URL.
- `http://localhost:3000/sitemap.xml` returns valid XML containing `/`, `/catalog`, category links, and all active `/products/[id]`.
- View Page Source on `/products/1` shows `<title>`, `<meta name="description">`, `<link rel="canonical">`, `og:*`, `twitter:*`, and `Product` + `BreadcrumbList` JSON-LD.
- View Page Source on `/cart` and `/login` shows `<meta name="robots" content="noindex, nofollow">`.

**Step 4: Commit**

```powershell
git add apps/web/lib/__tests__/seo.test.ts
git commit -m "test(web): add automated SEO hygiene and JSON-LD assertions"
```

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-12-29-technical-seo-hardening.md`. Two execution options:

1. **Subagent-Driven (this session):** Dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Parallel Session (separate):** Open a new session with `executing-plans`, batch execution with checkpoints.

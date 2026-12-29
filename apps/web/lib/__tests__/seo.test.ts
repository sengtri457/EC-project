import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import robots from "../../app/robots";
import sitemap from "../../app/sitemap";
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

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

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
    const out = serializeJsonLd({
      name: "</script><script>alert(1)</script>",
    });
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
    expect(urls.some((u) => u === getSiteOrigin())).toBe(true);
    expect(urls.some((u) => u.endsWith("/catalog"))).toBe(true);
  });
});

describe("static SEO hygiene", () => {
  it("marks private customer and admin routes as noindex, nofollow", () => {
    const privateRoutes = [
      "app/cart/layout.tsx",
      "app/checkout/layout.tsx",
      "app/login/layout.tsx",
      "app/account/layout.tsx",
      "app/orders/track/layout.tsx",
      "app/admin/layout.tsx",
      "app/invoice/[orderId]/page.tsx",
    ];
    for (const file of privateRoutes) {
      const content = readWeb(file);
      expect(content).toContain("index: false");
      expect(content).toContain("follow: false");
    }
  });

  it("sets metadataBase and renders JSON-LD on key SSR routes", () => {
    expect(readWeb("app/layout.tsx")).toContain("metadataBase");
    expect(readWeb("app/page.tsx")).toContain("application/ld+json");
    expect(readWeb("app/catalog/page.tsx")).toContain("application/ld+json");
    expect(readWeb("app/products/[id]/page.tsx")).toContain(
      "application/ld+json"
    );
  });
});

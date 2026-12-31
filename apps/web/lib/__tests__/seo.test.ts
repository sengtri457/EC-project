import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import robots from "../../app/robots";
import sitemap from "../../app/sitemap";
import {
  buildBreadcrumbJsonLd,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildProductSeoTitle,
  buildWebSiteJsonLd,
  getSiteOrigin,
  serializeJsonLd,
  toAbsoluteUrl,
} from "../seo";
import { loadImageAsPngDataUri } from "../ogImage";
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
    expect(org.name).toBe("ClothesDev");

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

    expect(prod.offers.shippingDetails.shippingRate.value).toBe("0.00");
    expect(prod.offers.shippingDetails.shippingDestination.addressCountry).toBe(
      "KH"
    );
    expect(prod.offers.hasMerchantReturnPolicy.merchantReturnDays).toBe(7);
    expect(prod.offers.hasMerchantReturnPolicy.applicableCountry).toBe("KH");

    const lowPrice = buildProductJsonLd({ ...sampleProduct, price: 18 });
    expect(lowPrice.offers.shippingDetails.shippingRate.value).toBe("1.50");

    const crumbs = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Catalog", path: "/catalog" },
    ]);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[0].position).toBe(1);
  });

  it("builds descriptive product SEO titles within recommended SERP length", () => {
    const shortProd: Product = {
      ...sampleProduct,
      title: "Raw Denim Jacket",
      audience: "men",
      category: "Clothes",
    };
    const shortInner = buildProductSeoTitle(shortProd);
    const shortFull = `${shortInner} | ClothesDev`;
    expect(shortInner).toContain("Men's");
    expect(shortFull.length).toBeGreaterThanOrEqual(45);
    expect(shortFull.length).toBeLessThanOrEqual(62);

    const longTitle = "Heavyweight Organic Cotton Utility Field Jacket";
    expect(
      buildProductSeoTitle({ ...sampleProduct, title: longTitle })
    ).toBe(longTitle);

    const duplicateCategory = buildProductSeoTitle({
      ...sampleProduct,
      title: "Heavyweight Oversized Cotton Hoodie",
      audience: "unisex",
      category: "Hoodies",
    });
    expect(duplicateCategory.toLowerCase().match(/hoodie/g)).toHaveLength(1);
  });
});

describe("OpenGraph PNG conversion", () => {
  it("converts local WebP assets to PNG data URIs and rejects unsafe paths", async () => {
    const uri = await loadImageAsPngDataUri("/collection/ctrl-blazer.webp");
    expect(uri).not.toBeNull();
    expect(uri?.startsWith("data:image/png;base64,")).toBe(true);
    const raw = Buffer.from((uri || "").split(",")[1], "base64");
    expect(raw.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    expect(await loadImageAsPngDataUri("/../../package.json")).toBeNull();
    expect(
      await loadImageAsPngDataUri("/collection/does-not-exist.webp")
    ).toBeNull();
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

  it("configures 1200x630 PNG OpenGraph cards, siteName, and public ISR caching", () => {
    const rootOg = readWeb("app/opengraph-image.tsx");
    const productOg = readWeb("app/products/[id]/opengraph-image.tsx");
    for (const src of [rootOg, productOg]) {
      expect(src).toContain("width: 1200");
      expect(src).toContain("height: 630");
      expect(src).toContain('"image/png"');
    }

    const productPage = readWeb("app/products/[id]/page.tsx");
    expect(productPage).toContain('export const dynamic = "force-dynamic"');
    expect(productPage).toContain("siteName: SITE_NAME");
    expect(productPage).toContain('locale: "en_US"');

    const catalogPage = readWeb("app/catalog/page.tsx");
    expect(catalogPage).toContain("siteName: SITE_NAME");
    expect(catalogPage).toContain('locale: "en_US"');
    expect(catalogPage).toContain('"/opengraph-image"');

    const api = readWeb("lib/api.ts");
    expect(api).toContain('cache: "no-store"');
    const orderFnSlice = api.slice(api.indexOf("export async function serverGetOrderByCode"));
    expect(orderFnSlice.slice(0, 600)).toContain('cache: "no-store"');
  });
});

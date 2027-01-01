import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

describe("storefront UX hygiene checks", () => {
  it("removes dead currency switcher, hard reloads, and mismatched labels in Header", () => {
    const header = readWeb("components/Header.tsx");
    expect(header).not.toContain("window.location.href");
    expect(header).not.toContain("EUR (€)");
    expect(header).not.toContain("concierge@clothes.com");
    expect(header).not.toContain("-30%");
    expect(header).toContain('search: "denim"');
    expect(header).not.toMatch(
      /subcategory:\s*"sweater"[\s\S]{0,160}Double Pleated Raw Denim/
    );
  });

  it("does not render raw &quot; entities inside CatalogFilterDrawer JSX template strings", () => {
    expect(readWeb("components/CatalogFilterDrawer.tsx")).not.toContain(
      "`&quot;"
    );
  });

  it("does not advertise unimplemented WELCOME10 promo code or 10% off promises", () => {
    for (const file of [
      "components/Footer.tsx",
      "app/page.tsx",
    ]) {
      const content = readWeb(file);
      expect(content).not.toContain("WELCOME10");
      expect(content.toLowerCase()).not.toContain("10% off");
    }
  });

  it("unifies Telegram handle and SKU format across Home, Footer, and Product Detail", () => {
    const home = readWeb("app/page.tsx");
    expect(home).not.toContain('href="https://t.me/"');
    expect(home).not.toContain("REF: CLO-00{product.id}");

    const footer = readWeb("components/Footer.tsx");
    expect(footer).not.toContain("clothesconcierge");
    expect(footer).toContain("https://t.me/clothescambodia");

    const productPage = readWeb("app/products/[id]/page.tsx");
    expect(productPage).not.toContain("REF: CTRL-00");
  });

  it("uses Clothes editorial tokens and links to /catalog on not-found page", () => {
    const notFound = readWeb("app/not-found.tsx");
    expect(notFound).toContain('href="/catalog"');
    expect(notFound).not.toContain("bg-neutral-950");
  });

  it("only links navigation and trending searches to seeded products", () => {
    type SeedProduct = Record<
      "title" | "description" | "audience" | "department" | "subcategory",
      string
    > & { fabric?: string };
    const { products } = JSON.parse(
      readWeb("../api/app/seed_data.json")
    ) as { products: SeedProduct[] };
    const countMatches = (filters: Record<string, string>) =>
      products.filter(
        (p) =>
          (!filters.audience ||
            [filters.audience, "unisex"].includes(p.audience)) &&
          (!filters.dept || p.department === filters.dept) &&
          (!filters.subcategory || p.subcategory === filters.subcategory) &&
          (!filters.search ||
            `${p.title}|${p.description}|${p.fabric ?? ""}`
              .toLowerCase()
              .includes(filters.search.toLowerCase()))
      ).length;

    const header = readWeb("components/Header.tsx");
    const trending = /TRENDING_SEARCHES = \[([^\]]+)\]/.exec(header)?.[1] ?? "";
    const terms = [...trending.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(terms.length).toBeGreaterThan(0);
    for (const search of terms) {
      expect(countMatches({ search }), search).toBeGreaterThan(0);
    }

    const headerLinks = [...header.matchAll(/navigateFilter\(\{([^}]*)\}\)/g)].map(
      (m) =>
        Object.fromEntries(
          [...m[1].matchAll(/(\w+):\s*"([^"]+)"/g)].map((pair) => [
            pair[1],
            pair[2],
          ])
        )
    );
    const linkSources = readWeb("components/Footer.tsx") + readWeb("app/sitemap.ts");
    const hrefLinks = [...linkSources.matchAll(/"\/catalog\?([^"]+)"/g)].map((m) =>
      Object.fromEntries(new URLSearchParams(m[1]))
    );
    expect(headerLinks.length).toBeGreaterThan(5);
    expect(hrefLinks.length).toBeGreaterThan(2);
    for (const filters of [...headerLinks, ...hrefLinks]) {
      expect(countMatches(filters), JSON.stringify(filters)).toBeGreaterThan(0);
    }

    expect(header.slice(header.indexOf("{isMobileMenuOpen && ("))).toContain(
      'href="/catalog"'
    );
  });

  it("posts the single footer newsletter form to the API", () => {
    expect(
      existsSync(resolve(process.cwd(), "components/NewsletterForm.tsx"))
    ).toBe(false);
    expect(readWeb("components/Footer.tsx")).toContain("subscribeToNewsletter");
  });

  it("uses one contact email everywhere", () => {
    for (const file of [
      "components/Header.tsx",
      "components/Footer.tsx",
      "lib/invoiceTemplate.ts",
    ]) {
      const content = readWeb(file);
      expect(content).toContain("CONTACT_EMAIL");
      expect(content).not.toMatch(/@clothes(brand|-shop)\.com/);
    }
  });

  it("removes legacy mock data and local orders modules", () => {
    expect(existsSync(resolve(process.cwd(), "data/products.ts"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "lib/orders.ts"))).toBe(false);
  });
});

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
      "components/NewsletterForm.tsx",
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

  it("removes legacy mock data and local orders modules", () => {
    expect(existsSync(resolve(process.cwd(), "data/products.ts"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "lib/orders.ts"))).toBe(false);
  });
});

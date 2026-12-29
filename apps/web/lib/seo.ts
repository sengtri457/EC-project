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
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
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

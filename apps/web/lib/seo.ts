import { FREE_PP_SHIPPING_THRESHOLD } from "@/lib/pricing";
import type { Product } from "@/types";

export const SITE_NAME = "ClothesDev";
export const CONTACT_EMAIL = "concierge@clothesdev.com";
export const SITE_DEFAULT_TITLE = "ClothesDev | Minimalism in Everyday Wear";
export const SITE_DEFAULT_DESCRIPTION =
  "Curated wardrobe essentials crafted from breathable sustainable fabrics for everyday wear, with Phnom Penh express delivery and Bakong KHQR checkout.";

const AUDIENCE_TITLE_MAP: Record<string, string> = {
  men: "Men's",
  women: "Women's",
  kids: "Kids'",
  unisex: "Unisex",
};

function formatTitleWord(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function titleContainsToken(titleLower: string, token: string): boolean {
  const normalized = token.toLowerCase().trim();
  if (!normalized) return true;
  if (titleLower.includes(normalized)) return true;
  const singular = normalized.endsWith("s") ? normalized.slice(0, -1) : normalized;
  return singular.length >= 4 && titleLower.includes(singular);
}

export function buildProductSeoTitle(product: Product): string {
  const base = (product.title || "").trim();
  if (!base || base.length >= 44) {
    return base;
  }

  const lower = base.toLowerCase();
  const suffixParts: string[] = [];
  const audienceKey = (product.audience || "").toLowerCase().trim();
  const audienceLabel = AUDIENCE_TITLE_MAP[audienceKey] || "";
  if (audienceLabel && !lower.includes(audienceKey)) {
    suffixParts.push(audienceLabel);
  }

  const categoryRaw = (product.category || product.department || "").trim();
  if (categoryRaw && !titleContainsToken(lower, categoryRaw)) {
    suffixParts.push(formatTitleWord(categoryRaw));
  }

  if (suffixParts.length === 0) {
    suffixParts.push("Minimalist Essential");
  }

  const plainSuffix = suffixParts.join(" ");
  const plainCandidate = `${base} - ${plainSuffix}`;
  if (plainCandidate.length > 48) {
    return base;
  }

  if (plainCandidate.length < 34) {
    const richCandidate = `${base} - Minimalist ${plainSuffix}`;
    if (richCandidate.length <= 48) {
      return richCandidate;
    }
  }

  return plainCandidate;
}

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
    email: CONTACT_EMAIL,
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
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: {
          "@type": "MonetaryAmount",
          value:
            Number(product.price) >= FREE_PP_SHIPPING_THRESHOLD
              ? "0.00"
              : "1.50",
          currency: "USD",
        },
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "KH",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: {
            "@type": "QuantitativeValue",
            minValue: 0,
            maxValue: 1,
            unitCode: "DAY",
          },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: 1,
            maxValue: 2,
            unitCode: "DAY",
          },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "KH",
        returnPolicyCategory:
          "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 7,
        returnMethod: "https://schema.org/ReturnInStore",
        returnFees: "https://schema.org/FreeReturn",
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

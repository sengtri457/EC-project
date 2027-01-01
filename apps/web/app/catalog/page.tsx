import type { Metadata } from "next";
import Link from "next/link";
import { serverGetProducts } from "@/lib/api";
import { SITE_NAME, buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo";
import CatalogClient from "@/components/CatalogClient";
import type {
  Audience,
  CatalogInitialFilters,
  Department,
  Subcategory,
} from "@/types";

export const dynamic = "force-dynamic";

const VALID_AUDIENCES: Audience[] = ["all", "men", "women", "kids", "unisex"];
const VALID_DEPARTMENTS: Department[] = [
  "all",
  "clothes",
  "shoes",
  "accessories",
];
const VALID_SORTS: CatalogInitialFilters["sort"][] = [
  "featured",
  "price-asc",
  "price-desc",
];

function firstParam(
  value: string | string[] | undefined
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function formatLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function parseCatalogParams(
  params: Record<string, string | string[] | undefined>
) {
  const rawAudience = (firstParam(params.audience) || "").trim().toLowerCase();
  const rawDept = (
    firstParam(params.dept) ||
    firstParam(params.department) ||
    ""
  )
    .trim()
    .toLowerCase();
  const rawSub = (firstParam(params.subcategory) || "").trim().toLowerCase();
  const rawQuery = (
    firstParam(params.q) ||
    firstParam(params.search) ||
    ""
  ).trim();
  const rawCapsule = (firstParam(params.capsule) || "").trim().toLowerCase();
  const rawSort = (firstParam(params.sort) || "").trim().toLowerCase();

  const initialFilters: CatalogInitialFilters = {
    audience: VALID_AUDIENCES.includes(rawAudience as Audience)
      ? (rawAudience as Audience)
      : "all",
    department: VALID_DEPARTMENTS.includes(rawDept as Department)
      ? (rawDept as Department)
      : "all",
    subcategory: (rawSub || "all") as Subcategory,
    capsule: rawCapsule || "all",
    q: rawQuery,
    sort: VALID_SORTS.includes(rawSort as CatalogInitialFilters["sort"])
      ? (rawSort as CatalogInitialFilters["sort"])
      : "featured",
  };

  return initialFilters;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const initialFilters = parseCatalogParams(await searchParams);

  const canonicalParams = new URLSearchParams();
  if (initialFilters.audience !== "all") {
    canonicalParams.set("audience", initialFilters.audience);
  }
  if (initialFilters.department !== "all") {
    canonicalParams.set("dept", initialFilters.department);
  }
  if (initialFilters.subcategory !== "all") {
    canonicalParams.set("subcategory", initialFilters.subcategory);
  }
  const canonicalQuery = canonicalParams.toString();
  const canonicalPath = canonicalQuery
    ? `/catalog?${canonicalQuery}`
    : "/catalog";

  const titleParts: string[] = [];
  if (initialFilters.audience !== "all") {
    titleParts.push(formatLabel(initialFilters.audience));
  }
  if (initialFilters.subcategory !== "all") {
    titleParts.push(formatLabel(initialFilters.subcategory));
  } else if (initialFilters.department !== "all") {
    titleParts.push(formatLabel(initialFilters.department));
  }

  const filteredLabel = titleParts.join(" ");
  const pageTitle = initialFilters.q
    ? `Search: ${initialFilters.q}`
    : filteredLabel
      ? filteredLabel.length < 18
        ? `${filteredLabel} Minimalist Collection`
        : `${filteredLabel} Collection`
      : "Shop Minimalist Clothing & Essentials";

  const description =
    "Browse curated essentials, knitwear, footwear, and accessories with Phnom Penh express delivery and nationwide Cambodia shipping.";

  return {
    title: pageTitle,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    robots: initialFilters.q
      ? { index: false, follow: true }
      : { index: true, follow: true },
    openGraph: {
      title: pageTitle,
      description,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: "en_US",
      type: "website",
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          type: "image/png",
          alt: `${pageTitle} | ${SITE_NAME}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description,
      images: ["/opengraph-image"],
    },
  };
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialFilters = parseCatalogParams(await searchParams);

  const products = await serverGetProducts({
    q: initialFilters.q || undefined,
    audience:
      initialFilters.audience !== "all" ? initialFilters.audience : undefined,
    dept:
      initialFilters.department !== "all"
        ? initialFilters.department
        : undefined,
    subcategory:
      initialFilters.subcategory !== "all"
        ? initialFilters.subcategory
        : undefined,
    capsule:
      initialFilters.capsule !== "all" ? initialFilters.capsule : undefined,
    sort: initialFilters.sort,
  });

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Store Catalog", path: "/catalog" },
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbJsonLd),
        }}
      />
      <nav
        aria-label="Breadcrumb"
        className="mb-4 flex items-center gap-2 text-xs font-mono text-ink-soft"
      >
        <Link
          href="/"
          className="hover:text-ink transition-colors underline underline-offset-4 decoration-ctrl-red"
        >
          Home
        </Link>
        <span>/</span>
        <span className="uppercase text-ink font-semibold">Store Catalog</span>
      </nav>

      <CatalogClient
        initialProducts={products}
        initialFilters={initialFilters}
      />
    </div>
  );
}

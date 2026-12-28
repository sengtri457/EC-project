import Link from "next/link";
import { serverGetProducts } from "@/lib/api";
import CatalogClient from "@/components/CatalogClient";
import type {
  Audience,
  CatalogInitialFilters,
  Department,
  Subcategory,
} from "@/types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "All Products - Clothes™ Cambodia",
  description:
    "Browse our complete collection of essentials, knitwear, footwear, and accessories with nationwide Cambodia delivery.",
};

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

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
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
    q: rawQuery,
    sort: VALID_SORTS.includes(rawSort as CatalogInitialFilters["sort"])
      ? (rawSort as CatalogInitialFilters["sort"])
      : "featured",
  };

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
    capsule: rawCapsule && rawCapsule !== "all" ? rawCapsule : undefined,
    sort: initialFilters.sort,
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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

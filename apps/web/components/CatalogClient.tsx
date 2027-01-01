"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { getProducts } from "@/lib/api";
import type {
  Audience,
  CatalogInitialFilters,
  Department,
  Product,
  Subcategory,
} from "@/types";
import CatalogFilterDrawer from "./CatalogFilterDrawer";
import ProductCard from "./ProductCard";

interface CatalogClientProps {
  initialProducts: Product[];
  initialFilters?: CatalogInitialFilters;
}

const DEFAULT_FILTERS: CatalogInitialFilters = {
  audience: "all",
  department: "all",
  subcategory: "all",
  capsule: "all",
  q: "",
  sort: "featured",
};

function serializeFilters(filters: CatalogInitialFilters): string {
  const params = new URLSearchParams();
  if (filters.audience !== "all") params.set("audience", filters.audience);
  if (filters.department !== "all") params.set("dept", filters.department);
  if (filters.subcategory !== "all")
    params.set("subcategory", filters.subcategory);
  if (filters.capsule !== "all") params.set("capsule", filters.capsule);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.sort !== "featured") params.set("sort", filters.sort);
  return params.toString();
}

function parseFiltersFromSearch(search: string): CatalogInitialFilters {
  const params = new URLSearchParams(search);
  const aud = (params.get("audience") || "").toLowerCase();
  const dept = (params.get("dept") || params.get("department") || "").toLowerCase();
  const sub = (params.get("subcategory") || "").toLowerCase();
  const capsule = (params.get("capsule") || "").trim().toLowerCase();
  const q = params.get("q") || params.get("search") || "";
  const sort = (params.get("sort") || "").toLowerCase();

  return {
    audience: ["all", "men", "women", "kids", "unisex"].includes(aud)
      ? (aud as Audience)
      : "all",
    department: ["all", "clothes", "shoes", "accessories"].includes(dept)
      ? (dept as Department)
      : "all",
    subcategory: (sub || "all") as Subcategory,
    capsule: capsule || "all",
    q,
    sort:
      sort === "price-asc" || sort === "price-desc" || sort === "featured"
        ? sort
        : "featured",
  };
}

export default function CatalogClient({
  initialProducts,
  initialFilters = DEFAULT_FILTERS,
}: CatalogClientProps) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [searchQuery, setSearchQuery] = useState(initialFilters.q);
  const [selectedAudience, setSelectedAudience] = useState<Audience>(
    initialFilters.audience
  );
  const [selectedDepartment, setSelectedDepartment] = useState<Department>(
    initialFilters.department
  );
  const [selectedSubcategory, setSelectedSubcategory] = useState<Subcategory>(
    initialFilters.subcategory
  );
  const [selectedCapsule, setSelectedCapsule] = useState(
    initialFilters.capsule
  );
  const [sortBy, setSortBy] = useState<"featured" | "price-asc" | "price-desc">(
    initialFilters.sort
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const lastFetchedKeyRef = useRef<string>(serializeFilters(initialFilters));
  const skipUrlSyncRef = useRef<boolean>(false);
  const fetchCounterRef = useRef<number>(0);

  useEffect(() => {
    const incomingKey = serializeFilters(initialFilters);
    if (incomingKey === lastFetchedKeyRef.current) {
      return;
    }
    lastFetchedKeyRef.current = incomingKey;
    skipUrlSyncRef.current = true;
    setProducts(initialProducts);
    setSearchQuery(initialFilters.q);
    setSelectedAudience(initialFilters.audience);
    setSelectedDepartment(initialFilters.department);
    setSelectedSubcategory(initialFilters.subcategory);
    setSelectedCapsule(initialFilters.capsule);
    setSortBy(initialFilters.sort);
    setLoadError(null);
  }, [initialProducts, initialFilters]);

  const syncFiltersFromLocation = useCallback(() => {
    if (typeof window === "undefined") return;
    const parsed = parseFiltersFromSearch(window.location.search);
    skipUrlSyncRef.current = true;
    setSelectedAudience(parsed.audience);
    setSelectedDepartment(parsed.department);
    setSelectedSubcategory(parsed.subcategory);
    setSelectedCapsule(parsed.capsule);
    setSearchQuery(parsed.q);
    setSortBy(parsed.sort);
  }, []);

  useEffect(() => {
    window.addEventListener("popstate", syncFiltersFromLocation);
    window.addEventListener("clothes:navigate-filter", syncFiltersFromLocation);

    return () => {
      window.removeEventListener("popstate", syncFiltersFromLocation);
      window.removeEventListener(
        "clothes:navigate-filter",
        syncFiltersFromLocation
      );
    };
  }, [syncFiltersFromLocation]);

  const fetchFilteredProducts = useCallback(
    async (filters: CatalogInitialFilters, updateUrl: boolean) => {
      const key = serializeFilters(filters);
      lastFetchedKeyRef.current = key;

      if (updateUrl && typeof window !== "undefined") {
        const nextUrl = key
          ? `${window.location.pathname}?${key}`
          : window.location.pathname;
        window.history.replaceState({}, "", nextUrl);
      }

      const requestId = ++fetchCounterRef.current;
      setIsLoading(true);
      setLoadError(null);
      try {
        const fetched = await getProducts({
          q: filters.q.trim() || undefined,
          audience: filters.audience !== "all" ? filters.audience : undefined,
          dept: filters.department !== "all" ? filters.department : undefined,
          subcategory:
            filters.subcategory !== "all" ? filters.subcategory : undefined,
          capsule: filters.capsule !== "all" ? filters.capsule : undefined,
          sort: filters.sort,
        });
        if (requestId === fetchCounterRef.current) {
          setProducts(fetched);
        }
      } catch {
        if (requestId === fetchCounterRef.current) {
          setLoadError("Unable to load matching products. Please try again.");
        }
      } finally {
        if (requestId === fetchCounterRef.current) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const currentFilters: CatalogInitialFilters = {
      audience: selectedAudience,
      department: selectedDepartment,
      subcategory: selectedSubcategory,
      capsule: selectedCapsule,
      q: searchQuery,
      sort: sortBy,
    };
    const nextKey = serializeFilters(currentFilters);
    const shouldUpdateUrl = !skipUrlSyncRef.current;
    skipUrlSyncRef.current = false;

    if (nextKey === lastFetchedKeyRef.current) {
      return;
    }

    const timeout = window.setTimeout(
      () => {
        void fetchFilteredProducts(currentFilters, shouldUpdateUrl);
      },
      searchQuery ? 200 : 0
    );

    return () => {
      window.clearTimeout(timeout);
    };
  }, [
    selectedAudience,
    selectedDepartment,
    selectedSubcategory,
    selectedCapsule,
    searchQuery,
    sortBy,
    fetchFilteredProducts,
  ]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedAudience("all");
    setSelectedDepartment("all");
    setSelectedSubcategory("all");
    setSelectedCapsule("all");
    setSortBy("featured");
  };

  const handleRetry = () => {
    void fetchFilteredProducts(
      {
        audience: selectedAudience,
        department: selectedDepartment,
        subcategory: selectedSubcategory,
        capsule: selectedCapsule,
        q: searchQuery,
        sort: sortBy,
      },
      false
    );
  };

  return (
    <section id="catalog" className="bg-backdrop py-4">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b-2 border-ink pb-6">
          <div>
            <span className="type-label text-xs uppercase tracking-widest text-ink-soft block">
              All Products
            </span>
            <h1 className="type-display mt-2 text-3xl sm:text-4xl text-ink">
              Complete Collection
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-ink-soft max-w-lg">
              Explore statement silhouettes across knitwear, tailoring, outerwear, and footwear.
            </p>
          </div>

          <div className="text-xs font-mono text-ink-soft shrink-0">
            {isLoading ? (
              <span>Updating results...</span>
            ) : (
              <span>
                Showing <span className="font-bold text-ink">{products.length}</span>{" "}
                {products.length === 1 ? "item" : "items"}
              </span>
            )}
          </div>
        </div>

        <CatalogFilterDrawer
          selectedAudience={selectedAudience}
          onSelectAudience={setSelectedAudience}
          selectedDepartment={selectedDepartment}
          onSelectDepartment={setSelectedDepartment}
          selectedSubcategory={selectedSubcategory}
          onSelectSubcategory={setSelectedSubcategory}
          selectedCapsule={selectedCapsule}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortBy={sortBy}
          onSortChange={setSortBy}
          filteredCount={products.length}
          totalCount={products.length}
          onReset={handleResetFilters}
        />

        {loadError && (
          <div
            role="alert"
            className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-ctrl-red/40 bg-ctrl-red/10 px-4 py-3 text-xs font-mono text-ctrl-red"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={handleRetry}
              className="type-label min-h-[36px] border border-ctrl-red bg-paper px-4 py-1.5 text-[11px] uppercase tracking-wider text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div
          className={`mt-8 border-t border-l border-border grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 transition-opacity ${
            isLoading ? "opacity-70" : "opacity-100"
          }`}
        >
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        {!isLoading && !loadError && products.length === 0 && (
          <div className="py-20 text-center border border-border bg-paper/60 mt-8">
            <p className="type-display text-lg text-ink">
              No matching silhouettes found
            </p>
            <p className="text-xs text-ink-soft mt-1 font-mono">
              No items match your filter criteria.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="type-label mt-5 px-5 py-2.5 bg-ink text-paper text-xs uppercase tracking-widest hover:bg-ink-soft transition-colors cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

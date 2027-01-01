"use client";

import { useCallback, useEffect, useState } from "react";
import AdminPagination from "@/components/admin/AdminPagination";
import AdminProductTable from "@/components/admin/AdminProductTable";
import { adminDeleteProduct, adminGetProducts } from "@/lib/api";
import type { AdminProductsResponse } from "@/types";

const PRODUCTS_PER_PAGE = 20;

export default function AdminProductsPage() {
  const [data, setData] = useState<AdminProductsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(
        await adminGetProducts({
          q: searchQuery.trim() || undefined,
          status: statusFilter !== "all" ? statusFilter : undefined,
          page,
          perPage: PRODUCTS_PER_PAGE,
        })
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load products."
      );
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadProducts]);

  const products = data?.products ?? [];
  const summary = loading ? undefined : data?.summary;

  const handleDeleteProduct = async (id: number) => {
    await adminDeleteProduct(id);
    if (products.length === 1 && page > 1) {
      setPage(page - 1);
    } else {
      await loadProducts();
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b-2 border-ink pb-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="type-label text-[11px] tracking-widest text-ink-soft">
            Inventory Management
          </p>
          <h1 className="type-display mt-1.5 text-3xl sm:text-4xl text-ink">
            Products
          </h1>
        </div>
        <p className="text-xs font-mono text-ink-soft">
          Changes persist directly to PostgreSQL and update the SSR storefront.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Matching Products
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-ink">
            {loading ? "-" : (data?.total ?? 0)}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Active
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-sage">
            {summary?.active ?? "-"}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Inactive
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-ink-soft">
            {summary?.inactive ?? "-"}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Low Stock (≤ 5)
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-terracotta">
            {summary?.lowStock ?? "-"}
          </p>
        </div>
      </div>

      <AdminProductTable
        products={products}
        loading={loading}
        error={error}
        searchQuery={searchQuery}
        onSearchChange={(value) => {
          setSearchQuery(value);
          setPage(1);
        }}
        statusFilter={statusFilter}
        onStatusFilterChange={(value) => {
          setStatusFilter(value);
          setPage(1);
        }}
        onDeleteProduct={handleDeleteProduct}
        onRetry={loadProducts}
      />

      {data && !error && (
        <AdminPagination
          label="products"
          page={data.page}
          pages={data.pages}
          total={data.total}
          disabled={loading}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}

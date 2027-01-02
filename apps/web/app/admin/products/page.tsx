"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AdminPagination from "@/components/admin/AdminPagination";
import AdminProductTable from "@/components/admin/AdminProductTable";
import AdminStatCard from "@/components/admin/AdminStatCard";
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
      void loadProducts();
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
    <div className="space-y-6 pb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Products
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Changes persist directly to PostgreSQL and update the SSR storefront.
          </p>
        </div>

        <Link
          href="/admin/products/new"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 self-start rounded-xl bg-[#0E0E12] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#944434] sm:self-auto whitespace-nowrap"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add New Product
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          title="Matching Products"
          value={data?.total ?? 0}
          icon="products"
          loading={loading}
        />
        <AdminStatCard
          title="Active"
          value={summary?.active ?? 0}
          icon="products"
          loading={loading}
        />
        <AdminStatCard
          title="Inactive"
          value={summary?.inactive ?? 0}
          icon="orders"
          loading={loading}
        />
        <AdminStatCard
          title="Low Stock (≤ 5)"
          value={summary?.lowStock ?? 0}
          badgeText={summary && summary.lowStock > 0 ? "Needs Restock" : undefined}
          badgeTone="warning"
          icon="alert"
          loading={loading}
        />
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
        onRetry={() => void loadProducts()}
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

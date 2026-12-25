"use client";

import { useCallback, useEffect, useState } from "react";
import AdminProductTable from "@/components/admin/AdminProductTable";
import { adminDeleteProduct, adminGetProducts } from "@/lib/api";
import type { Product } from "@/types";

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await adminGetProducts({
        q: searchQuery.trim() || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
      });
      setProducts(items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load products."
      );
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadProducts]);

  const handleDeleteProduct = async (id: number) => {
    await adminDeleteProduct(id);
    setProducts((prev) => prev.filter((item) => item.id !== id));
  };

  const activeCount = products.filter(
    (p) => (p.status || "active") === "active"
  ).length;
  const inactiveCount = products.length - activeCount;
  const lowStockCount = products.filter((p) => p.stock <= 5).length;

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
            Shown
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-ink">
            {loading ? "-" : products.length}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Active
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-sage">
            {loading ? "-" : activeCount}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Inactive
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-ink-soft">
            {loading ? "-" : inactiveCount}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Low Stock (≤ 5)
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-terracotta">
            {loading ? "-" : lowStockCount}
          </p>
        </div>
      </div>

      <AdminProductTable
        products={products}
        loading={loading}
        error={error}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        onDeleteProduct={handleDeleteProduct}
        onRetry={loadProducts}
      />
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import type { Product } from "@/types";

interface AdminProductTableProps {
  products: Product[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  onDeleteProduct: (id: number) => Promise<void>;
  onRetry: () => void;
}

export default function AdminProductTable({
  products,
  loading,
  error,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onDeleteProduct,
  onRetry,
}: AdminProductTableProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmDelete = async (id: number) => {
    setDeletingId(id);
    setDeleteError(null);
    try {
      await onDeleteProduct(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Failed to delete product."
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-border bg-paper p-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <label htmlFor="admin-product-search" className="sr-only">
              Search products
            </label>
            <input
              id="admin-product-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search by name, slug, or description..."
              className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink placeholder:text-placeholder focus:border-ink focus:bg-paper focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label htmlFor="admin-product-status" className="sr-only">
              Filter by status
            </label>
            <select
              id="admin-product-status"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              className="h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        <Link
          href="/admin/products/new"
          className="type-label inline-flex items-center justify-center h-10 px-5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors whitespace-nowrap shrink-0"
        >
          + Add New Product
        </Link>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="border border-error/40 bg-error/5 px-4 py-3 text-xs font-mono text-error flex items-center justify-between gap-3"
        >
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="underline hover:text-ink cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error ? (
        <div
          role="alert"
          className="border border-error/40 bg-paper p-8 text-center"
        >
          <p className="type-label text-xs tracking-widest text-error">
            Unable to Load Products
          </p>
          <p className="mt-2 text-sm text-ink-soft">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="type-label mt-4 px-5 py-2.5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="border border-border bg-paper overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-ink bg-surface text-[11px] font-mono uppercase tracking-wider text-ink-soft">
                <th scope="col" className="px-4 py-3 w-16">
                  ID
                </th>
                <th scope="col" className="px-4 py-3">
                  Name
                </th>
                <th scope="col" className="px-4 py-3 w-28 text-right">
                  Price
                </th>
                <th scope="col" className="px-4 py-3 w-24 text-right">
                  Stock
                </th>
                <th scope="col" className="px-4 py-3 w-28">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 w-48 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-xs font-mono text-ink-soft"
                  >
                    Loading inventory...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center"
                  >
                    <p className="text-sm text-ink font-medium">
                      No products found
                    </p>
                    <p className="mt-1 text-xs font-mono text-ink-soft">
                      Try adjusting your filters or create a new product.
                    </p>
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const status = product.status || "active";
                  const isActive = status === "active";
                  const isConfirming = confirmDeleteId === product.id;
                  const isDeleting = deletingId === product.id;
                  const imageSrc = product.image_url || product.thumbnail;

                  return (
                    <tr
                      key={product.id}
                      className="hover:bg-canvas/70 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-ink-soft">
                        #{product.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-12 w-10 shrink-0 border border-border bg-surface overflow-hidden flex items-center justify-center">
                            {imageSrc ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={imageSrc}
                                alt={product.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-[10px] font-mono text-ink-soft">
                                N/A
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-ink truncate">
                              {product.title}
                            </p>
                            <p className="text-[11px] font-mono text-ink-soft truncate">
                              {product.category || product.subcategory || "Uncategorized"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-ink font-semibold">
                        ${Number(product.price).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        <span
                          className={
                            product.stock === 0
                              ? "text-error font-bold"
                              : product.stock <= 5
                                ? "text-terracotta font-semibold"
                                : "text-ink"
                          }
                        >
                          {product.stock}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border ${
                            isActive
                              ? "border-sage/40 bg-sage/10 text-sage font-semibold"
                              : "border-border-strong bg-surface text-ink-soft"
                          }`}
                        >
                          {isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(product.id)}
                              disabled={isDeleting}
                              className="px-2.5 py-1 bg-error text-paper text-[11px] font-mono uppercase tracking-wider hover:bg-error/90 disabled:opacity-50 cursor-pointer"
                            >
                              {isDeleting ? "Deleting..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={isDeleting}
                              className="px-2.5 py-1 border border-border-strong text-ink text-[11px] font-mono uppercase tracking-wider hover:border-ink cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <Link
                              href={`/admin/products/${product.id}/edit`}
                              className="px-3 py-1 border border-border-strong bg-paper text-[11px] font-mono uppercase tracking-wider text-ink hover:border-ink hover:bg-surface transition-colors"
                            >
                              Edit
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setConfirmDeleteId(product.id);
                              }}
                              className="px-3 py-1 border border-error/40 bg-paper text-[11px] font-mono uppercase tracking-wider text-error hover:bg-error hover:text-paper transition-colors cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

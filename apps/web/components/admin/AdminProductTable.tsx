"use client";

import { useState } from "react";
import Link from "next/link";
import AdminConfirmDialog from "@/components/admin/AdminConfirmDialog";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import { formatUsd } from "@/lib/adminOrders";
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
  const [targetProduct, setTargetProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (!targetProduct) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteProduct(targetProduct.id);
      setTargetProduct(null);
    } catch (err) {
      setTargetProduct(null);
      setDeleteError(
        err instanceof Error ? err.message : "Failed to delete product."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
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
              className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10"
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
              className="h-11 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        <Link
          href="/admin/products/new"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-800 transition-colors hover:border-[#0E0E12] hover:bg-neutral-50 whitespace-nowrap"
        >
          + Add Product
        </Link>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900"
        >
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="font-semibold underline underline-offset-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs"
        >
          <p className="text-xs font-bold uppercase tracking-widest text-red-700">
            Unable to Load Products
          </p>
          <p className="mt-2 text-sm text-neutral-600">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 min-h-11 rounded-xl bg-[#0E0E12] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#944434] cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-xs">
          <table className="w-full min-w-[740px] border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                <th scope="col" className="w-16 px-4 py-3.5">
                  ID
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Name
                </th>
                <th scope="col" className="w-28 px-4 py-3.5 text-right">
                  Price
                </th>
                <th scope="col" className="w-32 px-4 py-3.5 text-right">
                  Stock
                </th>
                <th scope="col" className="w-28 px-4 py-3.5">
                  Status
                </th>
                <th scope="col" className="w-44 px-4 py-3.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-xs text-neutral-500"
                  >
                    Loading inventory...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="text-sm font-semibold text-neutral-900">
                      No products found
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      Try adjusting your filters or create a new product.
                    </p>
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const status = product.status || "active";
                  const imageSrc = product.image_url || product.thumbnail;
                  const stockBadgeStatus =
                    product.stock === 0
                      ? "out_of_stock"
                      : product.stock <= 5
                        ? "low_stock"
                        : "in_stock";

                  return (
                    <tr
                      key={product.id}
                      className="transition-colors hover:bg-neutral-50/70"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs text-neutral-500">
                        #{product.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100">
                            {imageSrc ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={imageSrc}
                                alt={product.title}
                                width={40}
                                height={48}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="font-mono text-[10px] text-neutral-500">
                                N/A
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-neutral-900">
                              {product.title}
                            </p>
                            <p className="truncate text-[11px] text-neutral-500">
                              {product.category || product.subcategory || "Uncategorized"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-bold text-neutral-900 tabular-nums">
                        {formatUsd(product.price)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminStatusBadge
                          size="sm"
                          status={stockBadgeStatus}
                          label={
                            product.stock === 0
                              ? "0 · Out"
                              : product.stock <= 5
                                ? `${product.stock} · Low`
                                : String(product.stock)
                          }
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <AdminStatusBadge
                          size="sm"
                          status={status}
                          label={status === "active" ? "Active" : "Inactive"}
                        />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/admin/products/${product.id}/edit`}
                            className="inline-flex min-h-9 items-center rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 transition-colors hover:border-[#0E0E12] hover:bg-neutral-50"
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setTargetProduct(product);
                            }}
                            className="inline-flex min-h-9 items-center rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-100 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <AdminConfirmDialog
        open={targetProduct !== null}
        title={targetProduct ? `Delete ${targetProduct.title}?` : "Delete product?"}
        description="This removes the product from the storefront catalog. Past order item snapshots stay preserved in order history."
        confirmLabel="Delete Product"
        cancelLabel="Cancel"
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setTargetProduct(null);
        }}
      />
    </div>
  );
}

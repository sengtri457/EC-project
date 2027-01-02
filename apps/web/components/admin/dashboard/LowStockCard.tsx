"use client";

import Link from "next/link";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import type { AdminLowStockItem } from "@/types";

interface LowStockCardProps {
  items: AdminLowStockItem[];
  threshold: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export default function LowStockCard({
  items,
  threshold,
  loading,
  error,
  onRetry,
}: LowStockCardProps) {
  return (
    <section className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-xs">
      <div>
        <div className="border-b border-neutral-100 px-5 py-4 sm:px-6">
          <h2 className="text-base font-bold tracking-tight text-neutral-900">
            Low Stock Watch
          </h2>
          <p className="mt-0.5 text-xs text-neutral-600">
            Active products or sizes at or below {threshold} units.
          </p>
        </div>

        {loading ? (
          <div className="space-y-3 p-5 sm:p-6">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-14 rounded-xl bg-neutral-100" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="bg-red-50 p-6 text-center">
            <p className="text-xs font-semibold text-red-900">
              Failed to load low stock items.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 min-h-11 rounded-xl border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-neutral-800">
              Inventory looks healthy
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              No active products or sizes are at or below {threshold} units.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-neutral-50 sm:px-6"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="h-11 w-9 shrink-0 overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100">
                    {item.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.thumbnail}
                        alt={item.title}
                        width={36}
                        height={44}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-neutral-900">
                      {item.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <AdminStatusBadge
                        size="sm"
                        status={item.stock === 0 ? "out_of_stock" : "low_stock"}
                        label={item.stock === 0 ? "Out of Stock" : `${item.stock} total`}
                      />
                      {item.lowSizes.slice(0, 4).map((sz) => (
                        <span
                          key={sz.sizeLabel}
                          className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                            sz.stock === 0
                              ? "border-red-200 bg-red-50 text-red-700"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {sz.sizeLabel}: {sz.stock}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <Link
                  href={`/admin/products/${item.id}/edit`}
                  className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 transition-colors hover:border-[#0E0E12] hover:bg-neutral-50"
                >
                  Restock
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-neutral-100 px-5 py-3 text-center">
        <Link
          href="/admin/products"
          className="inline-flex min-h-11 items-center text-xs font-semibold text-neutral-800 underline underline-offset-4 transition-colors hover:text-[#944434]"
        >
          Manage Products
        </Link>
      </div>
    </section>
  );
}

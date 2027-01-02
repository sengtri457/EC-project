"use client";

import Link from "next/link";
import { formatUsd } from "@/lib/adminOrders";
import type { AdminAnalyticsRange, AdminTopProduct } from "@/types";

const RANGE_LABELS: Record<AdminAnalyticsRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
};

interface TopProductsCardProps {
  products: AdminTopProduct[];
  range: AdminAnalyticsRange;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export default function TopProductsCard({
  products,
  range,
  loading,
  error,
  onRetry,
}: TopProductsCardProps) {
  const maxRevenue = Math.max(...products.map((p) => p.grossRevenue), 0);

  return (
    <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-xs">
      <div className="border-b border-neutral-100 px-5 py-4 sm:px-6">
        <h2 className="text-base font-bold tracking-tight text-neutral-900">
          Top-Selling Products
        </h2>
        <p className="mt-0.5 text-xs text-neutral-600">
          Ranked by recognized paid sales over the last {RANGE_LABELS[range]}.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3 p-5 sm:p-6">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-12 rounded-xl bg-neutral-100" />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="bg-red-50 p-6 text-center"
        >
          <p className="text-xs font-semibold text-red-900">
            Failed to load top-selling products.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 min-h-11 rounded-xl border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : products.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm font-semibold text-neutral-800">
            No paid product sales in this window
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Paid orders inside the selected timeframe will rank here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {products.map((item, idx) => {
            const pct =
              maxRevenue > 0
                ? Math.max(4, Math.round((item.grossRevenue / maxRevenue) * 100))
                : 0;
            return (
              <li
                key={`${item.productId ?? "deleted"}-${item.title}-${idx}`}
                className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-neutral-50/80 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                      idx === 0
                        ? "bg-[#944434] text-white"
                        : "bg-neutral-100 text-neutral-700"
                    }`}
                  >
                    #{idx + 1}
                  </span>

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

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.productId !== null ? (
                        <Link
                          href={`/admin/products/${item.productId}/edit`}
                          className="truncate text-xs font-semibold text-neutral-900 hover:text-[#944434] hover:underline"
                        >
                          {item.title}
                        </Link>
                      ) : (
                        <span className="truncate text-xs font-semibold text-neutral-700">
                          {item.title}{" "}
                          <span className="font-normal text-neutral-500">
                            (Deleted)
                          </span>
                        </span>
                      )}
                    </div>
                    <div
                      className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-neutral-100"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-[#944434]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-5 text-right text-xs tabular-nums">
                  <div>
                    <p className="font-mono font-semibold text-neutral-900">
                      {item.unitsSold}
                    </p>
                    <p className="text-[11px] uppercase text-neutral-500">Units</p>
                  </div>
                  <div>
                    <p className="font-mono font-semibold text-neutral-700">
                      {item.orderCount}
                    </p>
                    <p className="text-[11px] uppercase text-neutral-500">Orders</p>
                  </div>
                  <div className="min-w-[84px]">
                    <p className="font-mono font-bold text-neutral-900">
                      {formatUsd(item.grossRevenue)}
                    </p>
                    <p className="text-[11px] uppercase text-neutral-500">Revenue</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

"use client";

import Link from "next/link";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import {
  ORDER_STATUS_LABELS,
  formatOrderTimestamp,
  formatPaymentMethodLabel,
  formatUsd,
} from "@/lib/adminOrders";
import type { CanonicalOrderStatus, Order } from "@/types";

interface RecentOrdersCardProps {
  orders: Order[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export default function RecentOrdersCard({
  orders,
  loading,
  error,
  onRetry,
}: RecentOrdersCardProps) {
  return (
    <section className="flex h-full flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold tracking-tight text-neutral-900">
            Recent Orders
          </h2>
          <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
            Latest 5
          </span>
        </div>
        <p className="mt-0.5 text-xs text-neutral-600">
          Most recent customer orders sorted by creation time.
        </p>

        <div className="mt-5">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-20 rounded-xl border border-neutral-100 bg-neutral-50"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 text-center"
            >
              <p className="text-xs font-semibold text-red-900">
                Failed to load recent orders.
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-3 min-h-11 rounded-xl border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-xl border border-neutral-100 bg-neutral-50 p-8 text-center">
              <p className="text-sm font-semibold text-neutral-800">
                No orders yet
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Completed checkouts will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const statusKey = (order.status || "pending_payment") as CanonicalOrderStatus;
                const itemCount = order.items?.length ?? 0;
                return (
                  <div
                    key={order.id}
                    className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3.5 transition-colors hover:border-neutral-300 hover:bg-neutral-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-bold text-neutral-900">
                        {order.id}
                      </span>
                      <AdminStatusBadge
                        size="sm"
                        status={statusKey}
                        label={ORDER_STATUS_LABELS[statusKey] || statusKey}
                      />
                    </div>

                    <p className="mt-1.5 truncate text-xs font-medium text-neutral-800">
                      {order.customer?.name || "Customer"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-600">
                      {itemCount} {itemCount === 1 ? "item" : "items"} ·{" "}
                      {formatPaymentMethodLabel(
                        order.payment?.method || order.customer?.paymentMethod
                      )}{" "}
                      · {formatOrderTimestamp(order.createdAt)}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-neutral-200/70 pt-2.5">
                      <span className="font-mono text-xs font-bold text-neutral-900 tabular-nums">
                        {formatUsd(order.total)}
                      </span>
                      <Link
                        href={`/admin/orders/${encodeURIComponent(order.id)}`}
                        className="inline-flex min-h-9 items-center rounded-lg bg-[#0E0E12] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#944434]"
                      >
                        View Order
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 border-t border-neutral-100 pt-4 text-center">
        <Link
          href="/admin/orders"
          className="inline-flex min-h-11 items-center text-xs font-semibold text-neutral-800 underline underline-offset-4 transition-colors hover:text-[#944434]"
        >
          View All Orders
        </Link>
      </div>
    </section>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AdminPagination from "@/components/admin/AdminPagination";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import { adminGetOrders } from "@/lib/api";
import { KHR_RATE } from "@/lib/pricing";
import type { AdminOrdersResponse, CanonicalOrderStatus } from "@/types";

const ORDERS_PER_PAGE = 20;

const ORDER_STATUS_LABELS: Record<CanonicalOrderStatus, string> = {
  pending_payment: "Pending Payment",
  paid: "Paid",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const ORDER_STATUS_CLASSES: Record<string, string> = {
  pending_payment: "border-terracotta/40 bg-terracotta/10 text-terracotta",
  paid: "border-sage/40 bg-sage/10 text-sage",
  processing: "border-ink/30 bg-surface text-ink",
  shipped: "border-ink/40 bg-ink/5 text-ink",
  delivered: "border-sage/50 bg-sage/15 text-sage",
  cancelled: "border-error/40 bg-error/10 text-error",
};

function formatOrderDate(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminOrdersPage() {
  const { orderEventVersion } = useAdminAlerts();
  const [data, setData] = useState<AdminOrdersResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const latestLoadRef = useRef(0);
  const handledEventRef = useRef(orderEventVersion);

  const loadOrders = useCallback(
    async ({ silent = false } = {}) => {
      // Results for filters that have since changed are dropped.
      const loadId = silent ? latestLoadRef.current : ++latestLoadRef.current;
      const isCurrent = () => loadId === latestLoadRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const result = await adminGetOrders({
          q: searchQuery.trim() || undefined,
          status: statusFilter !== "all" ? statusFilter : undefined,
          page,
          perPage: ORDERS_PER_PAGE,
        });
        if (!isCurrent()) return;
        setData(result);
        setError(null);
      } catch (err) {
        if (silent || !isCurrent()) return;
        setError(err instanceof Error ? err.message : "Failed to load orders.");
      } finally {
        if (!silent && isCurrent()) setLoading(false);
      }
    },
    [searchQuery, statusFilter, page]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadOrders();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  useEffect(() => {
    if (handledEventRef.current === orderEventVersion) return;
    handledEventRef.current = orderEventVersion;
    void loadOrders({ silent: true });
  }, [orderEventVersion, loadOrders]);

  const orders = data?.orders ?? [];
  const summary = loading ? undefined : data?.summary;

  return (
    <div className="space-y-6">
      <div className="border-b-2 border-ink pb-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="type-label text-[11px] tracking-widest text-ink-soft">
            Order History
          </p>
          <h1 className="type-display mt-1.5 text-3xl sm:text-4xl text-ink">
            Orders
          </h1>
        </div>
        <p className="text-xs font-mono text-ink-soft">
          Review customer purchases, payment status, and shipping details.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Matching Orders
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-ink">
            {loading ? "-" : (data?.total ?? 0)}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Pending Payment
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-terracotta">
            {summary?.pendingPayment ?? "-"}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            Paid Revenue
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-sage">
            {summary ? `$${summary.paidRevenue.toFixed(2)}` : "-"}
          </p>
        </div>
        <div className="border border-border bg-paper p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
            COD to Collect
          </p>
          <p className="mt-1.5 text-2xl font-mono font-bold text-ink">
            {summary ? `$${summary.unpaidCodTotal.toFixed(2)}` : "-"}
          </p>
          {summary && (
            <p className="mt-1 text-[11px] font-mono text-ink-soft">
              {summary.unpaidCodCount}{" "}
              {summary.unpaidCodCount === 1 ? "order" : "orders"} not yet paid
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 border border-border bg-paper p-4">
        <div className="relative flex-1 max-w-md">
          <label htmlFor="admin-order-search" className="sr-only">
            Search orders
          </label>
          <input
            id="admin-order-search"
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by order ID, name, phone, email, or address..."
            className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink placeholder:text-placeholder focus:border-ink focus:bg-paper focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="admin-order-status" className="sr-only">
            Filter by order status
          </label>
          <select
            id="admin-order-status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none cursor-pointer"
          >
            <option value="all">All Statuses</option>
            {(Object.keys(ORDER_STATUS_LABELS) as CanonicalOrderStatus[]).map(
              (statusKey) => (
                <option key={statusKey} value={statusKey}>
                  {ORDER_STATUS_LABELS[statusKey]}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="border border-error/40 bg-paper p-8 text-center"
        >
          <p className="type-label text-xs tracking-widest text-error">
            Unable to Load Orders
          </p>
          <p className="mt-2 text-sm text-ink-soft">{error}</p>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="type-label mt-4 px-5 py-2.5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="border border-border bg-paper overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-ink bg-surface text-[11px] font-mono uppercase tracking-wider text-ink-soft">
                <th scope="col" className="px-4 py-3">
                  Order ID
                </th>
                <th scope="col" className="px-4 py-3">
                  Customer Name
                </th>
                <th scope="col" className="px-4 py-3">
                  Phone Number
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Total Amount
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Order Date
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-xs font-mono text-ink-soft"
                  >
                    Loading order history...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-ink">
                      No orders found
                    </p>
                    <p className="mt-1 text-xs font-mono text-ink-soft">
                      Completed customer orders will appear here.
                    </p>
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const statusKey = (order.status || "pending_payment") as CanonicalOrderStatus;
                  const statusLabel = ORDER_STATUS_LABELS[statusKey] || statusKey;
                  const statusClass =
                    ORDER_STATUS_CLASSES[statusKey] ||
                    "border-border-strong bg-surface text-ink-soft";
                  const totalUsd = Number(order.total || 0);
                  const totalKhr =
                    order.totalKhr ?? Math.round(totalUsd * KHR_RATE);

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-canvas/70 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                        {order.id}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">
                          {order.customer?.name || "-"}
                        </p>
                        {order.customer?.email && (
                          <p className="text-[11px] font-mono text-ink-soft">
                            {order.customer.email}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink">
                        {order.customer?.phone || "-"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <p className="text-xs font-semibold text-ink">
                          ${totalUsd.toFixed(2)}
                        </p>
                        <p className="text-[11px] text-ink-soft">
                          {totalKhr.toLocaleString("en-US")} KHR
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border font-semibold whitespace-nowrap ${statusClass}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-soft whitespace-nowrap">
                        {formatOrderDate(order.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(order.id)}`}
                          className="inline-flex items-center px-3 py-1.5 border border-border-strong bg-paper text-[11px] font-mono uppercase tracking-wider text-ink hover:border-ink hover:bg-surface transition-colors whitespace-nowrap"
                        >
                          View Order Details
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && !error && (
        <AdminPagination
          label="orders"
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

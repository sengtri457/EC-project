"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AdminPagination from "@/components/admin/AdminPagination";
import AdminStatCard from "@/components/admin/AdminStatCard";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import OrderQuickActions from "@/components/admin/OrderQuickActions";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import {
  CANONICAL_ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  formatOrderTimestamp,
  formatPaymentMethodLabel,
  formatUsd,
} from "@/lib/adminOrders";
import { adminGetOrders } from "@/lib/api";
import { KHR_RATE } from "@/lib/pricing";
import type { AdminOrdersResponse, CanonicalOrderStatus } from "@/types";

const ORDERS_PER_PAGE = 20;

const STATUS_TABS: Array<{ key: "all" | CanonicalOrderStatus; label: string }> = [
  { key: "all", label: "All" },
  ...CANONICAL_ORDER_STATUSES.map((key) => ({
    key,
    label: ORDER_STATUS_LABELS[key],
  })),
];

export default function AdminOrdersPage() {
  const { orderEventVersion } = useAdminAlerts();
  const [data, setData] = useState<AdminOrdersResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CanonicalOrderStatus>("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const latestLoadRef = useRef(0);
  const handledEventRef = useRef(orderEventVersion);

  const loadOrders = useCallback(
    async ({ silent = false } = {}) => {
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
          paymentMethod: paymentFilter !== "all" ? paymentFilter : undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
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
    [searchQuery, statusFilter, paymentFilter, dateFrom, dateTo, page]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOrders();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  useEffect(() => {
    if (handledEventRef.current === orderEventVersion) return;
    handledEventRef.current = orderEventVersion;
    void loadOrders({ silent: true });
  }, [orderEventVersion, loadOrders]);

  const hasFilters = Boolean(
    searchQuery.trim() ||
      statusFilter !== "all" ||
      paymentFilter !== "all" ||
      dateFrom ||
      dateTo
  );

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setPaymentFilter("all");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  const orders = data?.orders ?? [];
  const summary = loading ? undefined : data?.summary;
  const statusCounts = data?.statusCounts;

  return (
    <div className="space-y-6 pb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Orders Pipeline
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Filter orders, verify Bakong KHQR payments, and advance fulfillment states.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOrders()}
          disabled={loading}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 self-start rounded-xl border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-800 shadow-xs transition-colors hover:bg-neutral-50 disabled:opacity-50 sm:self-auto cursor-pointer"
        >
          <svg className="h-3.5 w-3.5 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          title="Matching Orders"
          value={data?.total ?? 0}
          icon="orders"
          loading={loading}
        />
        <AdminStatCard
          title="Pending Payment"
          value={summary?.pendingPayment ?? 0}
          icon="alert"
          loading={loading}
        />
        <AdminStatCard
          title="Paid Revenue"
          value={formatUsd(summary?.paidRevenue)}
          icon="currency"
          loading={loading}
        />
        <AdminStatCard
          title="COD to Collect"
          value={formatUsd(summary?.unpaidCodTotal)}
          subtext={
            summary
              ? `${summary.unpaidCodCount} ${summary.unpaidCodCount === 1 ? "order" : "orders"} not yet paid`
              : undefined
          }
          icon="currency"
          loading={loading}
        />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white p-2 shadow-xs">
        <div
          role="tablist"
          aria-label="Filter orders by status"
          className="flex min-w-max items-center gap-1"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            const count = statusCounts ? statusCounts[tab.key] : undefined;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] whitespace-nowrap cursor-pointer ${
                  active
                    ? "bg-[#0E0E12] text-white"
                    : "text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                }`}
              >
                <span>{tab.label}</span>
                {count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-xs md:grid-cols-12 md:items-end">
        <div className="md:col-span-4">
          <label
            htmlFor="admin-order-search"
            className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-neutral-500"
          >
            Search
          </label>
          <input
            id="admin-order-search"
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Order ID, name, phone, email, or address..."
            className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10"
          />
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="admin-order-payment"
            className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-neutral-500"
          >
            Payment Method
          </label>
          <select
            id="admin-order-payment"
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
            className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10 cursor-pointer"
          >
            <option value="all">All Payment Methods</option>
            <option value="khqr">Bakong KHQR</option>
            <option value="cod">Cash on Delivery</option>
            <option value="card">Card</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="admin-order-date-from"
            className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-neutral-500"
          >
            From Date
          </label>
          <input
            id="admin-order-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10"
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="admin-order-date-to"
            className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-neutral-500"
          >
            To Date
          </label>
          <input
            id="admin-order-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10"
          />
        </div>

        <div className="md:col-span-1">
          <button
            type="button"
            disabled={!hasFilters}
            onClick={clearFilters}
            className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {actionMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="font-semibold underline underline-offset-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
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
            Unable to Load Orders
          </p>
          <p className="mt-2 text-sm text-neutral-600">{error}</p>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="mt-4 min-h-11 rounded-xl bg-[#0E0E12] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#944434] cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-xs">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                <th scope="col" className="px-4 py-3.5">
                  Order ID
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Customer
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Payment
                </th>
                <th scope="col" className="px-4 py-3.5 text-right">
                  Total
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Status
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Date
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Quick Actions
                </th>
                <th scope="col" className="px-4 py-3.5 text-right">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-12 text-center text-xs text-neutral-500"
                  >
                    Loading order history...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="text-sm font-semibold text-neutral-900">
                      No orders found
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      {hasFilters
                        ? "Try adjusting or clearing your filters."
                        : "Completed customer orders will appear here."}
                    </p>
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const statusKey = (order.status || "pending_payment") as CanonicalOrderStatus;
                  const totalUsd = Number(order.total || 0);
                  const totalKhr = order.totalKhr ?? Math.round(totalUsd * KHR_RATE);
                  const method = order.payment?.method || order.customer?.paymentMethod;
                  const paymentStatus = order.payment?.status || order.paymentStatus;

                  return (
                    <tr
                      key={order.id}
                      className="transition-colors hover:bg-neutral-50/70"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-neutral-900 whitespace-nowrap">
                        {order.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-semibold text-neutral-900">
                          {order.customer?.name || "-"}
                        </p>
                        <p className="font-mono text-[11px] text-neutral-500">
                          {order.customer?.phone || "-"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-medium text-neutral-800">
                          {formatPaymentMethodLabel(method)}
                        </p>
                        <p className="text-[11px] uppercase text-neutral-500">
                          {paymentStatus || "-"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="text-xs font-bold text-neutral-900">
                          {formatUsd(totalUsd)}
                        </p>
                        <p className="text-[11px] text-neutral-500">
                          {totalKhr.toLocaleString("en-US")} KHR
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <AdminStatusBadge
                          size="sm"
                          status={statusKey}
                          label={ORDER_STATUS_LABELS[statusKey] || statusKey}
                        />
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-neutral-600 whitespace-nowrap">
                        {formatOrderTimestamp(order.createdAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <OrderQuickActions
                          compact
                          order={order}
                          onStatusUpdated={(_updated, msg) => {
                            setActionError(null);
                            setActionMessage(msg);
                            void loadOrders({ silent: true });
                          }}
                          onError={(msg) => {
                            setActionMessage(null);
                            setActionError(msg);
                          }}
                        />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(order.id)}`}
                          className="inline-flex min-h-9 items-center rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 transition-colors hover:border-[#0E0E12] hover:bg-neutral-50 whitespace-nowrap"
                        >
                          View Details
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

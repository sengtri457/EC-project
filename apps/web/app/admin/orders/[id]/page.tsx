"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import { ApiError, adminGetOrder, adminUpdateOrderStatus } from "@/lib/api";
import { KHR_RATE } from "@/lib/pricing";
import type { CanonicalOrderStatus, Order } from "@/types";

const CANONICAL_STATUSES: { value: CanonicalOrderStatus; label: string }[] = [
  { value: "pending_payment", label: "Pending Payment" },
  { value: "paid", label: "Paid" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const ALLOWED_TRANSITIONS: Record<CanonicalOrderStatus, CanonicalOrderStatus[]> = {
  pending_payment: ["paid", "cancelled"],
  paid: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "delivered", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

const STATUS_BADGE_CLASSES: Record<string, string> = {
  pending_payment: "border-terracotta/40 bg-terracotta/10 text-terracotta",
  paid: "border-sage/40 bg-sage/10 text-sage",
  processing: "border-ink/30 bg-surface text-ink",
  shipped: "border-ink/40 bg-ink/5 text-ink",
  delivered: "border-sage/50 bg-sage/15 text-sage",
  cancelled: "border-error/40 bg-error/10 text-error",
};

function formatDateTime(value?: string | null): string {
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

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderCode = decodeURIComponent(params.id || "");

  const { orderEventVersion, lastEventOrderCode } = useAdminAlerts();
  const [order, setOrder] = useState<Order | null>(null);
  const [selectedStatus, setSelectedStatus] =
    useState<CanonicalOrderStatus>("pending_payment");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!orderCode) return;
    setLoading(true);
    setError(null);
    try {
      const data = await adminGetOrder(orderCode);
      setOrder(data);
      const current = (data.status || "pending_payment") as CanonicalOrderStatus;
      setSelectedStatus(
        CANONICAL_STATUSES.some((s) => s.value === current)
          ? current
          : "pending_payment"
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError("Order not found.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to load order.");
      }
    } finally {
      setLoading(false);
    }
  }, [orderCode]);

  useEffect(() => {
    if (!orderCode) return;
    let cancelled = false;
    adminGetOrder(orderCode)
      .then((data) => {
        if (cancelled) return;
        setOrder(data);
        const current = (data.status ||
          "pending_payment") as CanonicalOrderStatus;
        setSelectedStatus(
          CANONICAL_STATUSES.some((s) => s.value === current)
            ? current
            : "pending_payment"
        );
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setError("Order not found.");
        } else {
          setError(err instanceof Error ? err.message : "Failed to load order.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [orderCode]);

  useEffect(() => {
    if (!orderCode || orderEventVersion === 0) return;
    if (lastEventOrderCode && lastEventOrderCode !== orderCode) return;
    let cancelled = false;
    adminGetOrder(orderCode)
      .then((data) => {
        if (cancelled) return;
        const current = (data.status ||
          "pending_payment") as CanonicalOrderStatus;
        setOrder(data);
        // Keep a status the admin already picked if it is still a valid next step.
        setSelectedStatus((picked) =>
          ALLOWED_TRANSITIONS[current]?.includes(picked) ? picked : current
        );
      })
      .catch(() => {
        // Keep showing the current order if a background refresh fails.
      });
    return () => {
      cancelled = true;
    };
  }, [orderCode, orderEventVersion, lastEventOrderCode]);

  const handleUpdateStatus = async () => {
    if (!order) return;
    setUpdating(true);
    setStatusMessage(null);
    setStatusError(null);
    try {
      const updated = await adminUpdateOrderStatus(order.id, selectedStatus);
      setOrder(updated);
      setStatusMessage("Order status updated.");
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : "Failed to update order status."
      );
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="border border-border bg-paper p-10 text-center text-xs font-mono text-ink-soft">
        Loading order details...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div
        role="alert"
        className="border border-error/40 bg-paper p-8 text-center"
      >
        <p className="type-label text-xs tracking-widest text-error">
          {error || "Order not found."}
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          {error !== "Order not found." && (
            <button
              type="button"
              onClick={loadOrder}
              className="type-label px-5 py-2.5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors cursor-pointer"
            >
              Retry
            </button>
          )}
          <Link
            href="/admin/orders"
            className="type-label px-5 py-2.5 border border-border-strong text-ink text-xs tracking-wider hover:border-ink transition-colors"
          >
            Back to Orders
          </Link>
        </div>
      </div>
    );
  }

  const currentStatus = (order.status || "pending_payment") as CanonicalOrderStatus;
  const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];
  const selectableStatuses = CANONICAL_STATUSES.filter(
    (s) => s.value === currentStatus || allowedNext.includes(s.value)
  );
  const isTerminalStatus = allowedNext.length === 0;
  const invoiceHref = order.receiptToken
    ? `/invoice/${encodeURIComponent(order.id)}?token=${encodeURIComponent(order.receiptToken)}`
    : `/invoice/${encodeURIComponent(order.id)}`;

  const totalUsd = Number(order.total || 0);
  const totalKhr = order.totalKhr ?? Math.round(totalUsd * KHR_RATE);
  const badgeClass =
    STATUS_BADGE_CLASSES[order.status || "pending_payment"] ||
    "border-border-strong bg-surface text-ink-soft";
  const statusLabel =
    CANONICAL_STATUSES.find((s) => s.value === order.status)?.label ||
    order.status ||
    "Pending Payment";

  const shippingAddress =
    order.customer?.address ||
    [
      order.customer?.streetAddress,
      order.customer?.sangkatCommune,
      order.customer?.khanDistrict,
      order.customer?.cityProvince,
      order.customer?.country,
    ]
      .filter(Boolean)
      .join(", ");

  return (
    <div className="space-y-6">
      <div className="border-b-2 border-ink pb-5 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <Link
            href="/admin/orders"
            className="text-xs font-mono uppercase tracking-wider text-ink-soft hover:text-ink transition-colors"
          >
            ← Back to Orders
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="type-display text-2xl sm:text-4xl text-ink">
              {order.id}
            </h1>
            <span
              className={`inline-flex items-center px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider border font-semibold ${badgeClass}`}
            >
              {statusLabel}
            </span>
          </div>
          <p className="mt-1.5 text-xs font-mono text-ink-soft">
            Placed {formatDateTime(order.createdAt)}
            {order.paidAt ? ` | Paid ${formatDateTime(order.paidAt)}` : ""}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <label htmlFor="admin-order-status-select" className="sr-only">
            Update order status
          </label>
          <select
            id="admin-order-status-select"
            value={selectedStatus}
            disabled={isTerminalStatus || updating}
            onChange={(e) =>
              setSelectedStatus(e.target.value as CanonicalOrderStatus)
            }
            className="h-10 border border-border-strong bg-paper px-3 text-xs font-mono text-ink focus:border-ink focus:outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {selectableStatuses.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleUpdateStatus}
            disabled={isTerminalStatus || updating || selectedStatus === order.status}
            className="type-label h-10 px-5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            {updating ? "Updating..." : isTerminalStatus ? "Final State" : "Update Status"}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="border border-sage/40 bg-sage/10 px-4 py-2.5 text-xs font-mono text-sage"
        >
          {statusMessage}
        </div>
      )}

      {statusError && (
        <div
          role="alert"
          className="border border-error/40 bg-error/5 px-4 py-2.5 text-xs font-mono text-error"
        >
          {statusError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <section className="border border-border bg-paper overflow-x-auto">
            <div className="border-b border-border bg-surface px-5 py-3">
              <h2 className="type-label text-xs tracking-wider text-ink">
                Purchased Items ({order.items?.length || 0})
              </h2>
            </div>

            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-[11px] font-mono uppercase tracking-wider text-ink-soft">
                  <th scope="col" className="px-5 py-3">
                    Item
                  </th>
                  <th scope="col" className="px-4 py-3 text-right w-24">
                    Unit Price
                  </th>
                  <th scope="col" className="px-4 py-3 text-right w-16">
                    Qty
                  </th>
                  <th scope="col" className="px-5 py-3 text-right w-28">
                    Subtotal
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {(order.items || []).map((item, idx) => {
                  const unitPrice = Number(item.price || 0);
                  const lineTotal =
                    item.lineTotal !== undefined
                      ? Number(item.lineTotal)
                      : unitPrice * item.quantity;
                  return (
                    <tr key={`${item.productId}-${idx}`}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-10 shrink-0 border border-border bg-surface overflow-hidden flex items-center justify-center">
                            {item.thumbnail ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.thumbnail}
                                alt={item.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-[10px] font-mono text-ink-soft">
                                N/A
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="font-medium text-ink">
                              {item.title}
                              {item.size && (
                                <span className="ml-2 inline-block border border-border bg-surface px-1.5 py-0.5 text-[10px] font-mono uppercase text-ink-soft">
                                  Size: {item.size}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] font-mono text-ink-soft">
                              Product ID: #{item.productId}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-ink">
                        ${unitPrice.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-ink">
                        {item.quantity}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-ink">
                        ${lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="border border-border bg-paper p-5">
            <h2 className="type-label text-xs tracking-wider text-ink border-b border-border pb-3">
              Order Summary
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm font-mono">
              <div className="flex items-center justify-between">
                <dt className="text-ink-soft">Subtotal</dt>
                <dd className="text-ink">
                  ${Number(order.subtotal || 0).toFixed(2)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-soft">Shipping Fee</dt>
                <dd className="text-ink">
                  {Number(order.shippingCost || 0) === 0
                    ? "Free ($0.00)"
                    : `$${Number(order.shippingCost || 0).toFixed(2)}`}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-soft">Tax</dt>
                <dd className="text-ink">
                  ${Number(order.tax || 0).toFixed(2)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3 text-base font-bold">
                <dt className="text-ink">Total (USD)</dt>
                <dd className="text-ink">${totalUsd.toFixed(2)}</dd>
              </div>
              <div className="flex items-center justify-between text-xs text-ink-soft">
                <dt>Total (KHR)</dt>
                <dd>{totalKhr.toLocaleString("en-US")} KHR</dd>
              </div>
            </dl>
          </section>
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <section className="border border-border bg-paper p-5 space-y-3">
            <h2 className="type-label text-xs tracking-wider text-ink border-b border-border pb-3">
              Customer &amp; Shipping
            </h2>
            <div className="space-y-2 text-sm">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-ink-soft">
                  Full Name
                </p>
                <p className="font-medium text-ink">
                  {order.customer?.name || "-"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-ink-soft">
                  Email
                </p>
                <p className="font-mono text-xs text-ink break-all">
                  {order.customer?.email || "-"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-ink-soft">
                  Phone Number
                </p>
                <p className="font-mono text-xs text-ink">
                  {order.customer?.phone || "-"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-ink-soft">
                  Shipping Address
                </p>
                <p className="text-xs text-ink leading-relaxed">
                  {shippingAddress || "-"}
                </p>
              </div>
              {order.customer?.orderNotes && (
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-ink-soft">
                    Order Notes
                  </p>
                  <p className="text-xs text-ink-soft leading-relaxed">
                    {order.customer.orderNotes}
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="border border-border bg-paper p-5 space-y-3">
            <h2 className="type-label text-xs tracking-wider text-ink border-b border-border pb-3">
              Payment Details
            </h2>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between">
                <span className="text-ink-soft">Method</span>
                <span className="uppercase text-ink font-semibold">
                  {order.payment?.method || order.customer?.paymentMethod || "-"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-soft">Provider</span>
                <span className="text-ink">{order.payment?.provider || "-"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-soft">Payment Status</span>
                <span className="uppercase font-semibold text-ink">
                  {order.payment?.status || order.paymentStatus || "-"}
                </span>
              </div>
              {order.payment?.khqrMd5 && (
                <div className="pt-2 border-t border-border">
                  <p className="text-[10px] uppercase text-ink-soft">KHQR MD5</p>
                  <p className="mt-0.5 break-all text-[11px] text-ink">
                    {order.payment.khqrMd5}
                  </p>
                </div>
              )}
            </div>
          </section>

          <Link
            href={invoiceHref}
            target="_blank"
            rel="noopener noreferrer"
            className="type-label block w-full text-center px-5 py-3 border border-border-strong bg-paper text-xs tracking-wider text-ink hover:border-ink transition-colors"
          >
            Open Customer Invoice ↗
          </Link>
        </aside>
      </div>
    </div>
  );
}

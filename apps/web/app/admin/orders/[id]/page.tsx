"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import OrderQuickActions from "@/components/admin/OrderQuickActions";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import {
  ORDER_STATUS_LABELS,
  formatOrderTimestamp,
  formatPaymentMethodLabel,
  formatUsd,
} from "@/lib/adminOrders";
import { ApiError, adminGetOrder } from "@/lib/api";
import { KHR_RATE } from "@/lib/pricing";
import type { CanonicalOrderStatus, Order } from "@/types";

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderCode = decodeURIComponent(params.id || "");

  const { orderEventVersion, lastEventOrderCode } = useAdminAlerts();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!orderCode) return;
    setLoading(true);
    setError(null);
    try {
      const data = await adminGetOrder(orderCode);
      setOrder(data);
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
        setOrder(data);
      })
      .catch(() => {
        // Keep showing the current order if a background refresh fails.
      });
    return () => {
      cancelled = true;
    };
  }, [orderCode, orderEventVersion, lastEventOrderCode]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-neutral-200/80 bg-white p-10 text-center text-xs text-neutral-500 shadow-xs">
        Loading order details...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs"
      >
        <p className="text-xs font-bold uppercase tracking-widest text-red-700">
          {error || "Order not found."}
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          {error !== "Order not found." && (
            <button
              type="button"
              onClick={loadOrder}
              className="min-h-11 rounded-xl bg-[#0E0E12] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#944434] cursor-pointer"
            >
              Retry
            </button>
          )}
          <Link
            href="/admin/orders"
            className="inline-flex min-h-11 items-center rounded-xl border border-neutral-300 bg-white px-5 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50"
          >
            Back to Orders
          </Link>
        </div>
      </div>
    );
  }

  const currentStatus = (order.status || "pending_payment") as CanonicalOrderStatus;
  const invoiceHref = order.receiptToken
    ? `/invoice/${encodeURIComponent(order.id)}?token=${encodeURIComponent(order.receiptToken)}`
    : `/invoice/${encodeURIComponent(order.id)}`;

  const totalUsd = Number(order.total || 0);
  const totalKhr = order.totalKhr ?? Math.round(totalUsd * KHR_RATE);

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
    <div className="space-y-6 pb-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            href="/admin/orders"
            className="text-xs font-semibold text-neutral-600 transition-colors hover:text-neutral-900"
          >
            ← Back to Orders
          </Link>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
              {order.id}
            </h1>
            <AdminStatusBadge
              status={currentStatus}
              label={ORDER_STATUS_LABELS[currentStatus] || currentStatus}
            />
          </div>
          <p className="mt-1.5 text-xs text-neutral-600">
            Placed {formatOrderTimestamp(order.createdAt)}
            {order.paidAt ? ` · Paid ${formatOrderTimestamp(order.paidAt)}` : ""}
          </p>
        </div>

        <OrderQuickActions
          order={order}
          onStatusUpdated={(updated, msg) => {
            setOrder(updated);
            setStatusError(null);
            setStatusMessage(msg);
          }}
          onError={(msg) => {
            setStatusMessage(null);
            setStatusError(msg);
          }}
        />
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          {statusMessage}
        </div>
      )}

      {statusError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900"
        >
          {statusError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-xs">
            <div className="border-b border-neutral-100 bg-neutral-50 px-5 py-3.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                Purchased Items ({order.items?.length || 0})
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-100 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    <th scope="col" className="px-5 py-3">
                      Item
                    </th>
                    <th scope="col" className="w-24 px-4 py-3 text-right">
                      Unit Price
                    </th>
                    <th scope="col" className="w-16 px-4 py-3 text-right">
                      Qty
                    </th>
                    <th scope="col" className="w-28 px-5 py-3 text-right">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-sm">
                  {(order.items || []).map((item, idx) => {
                    const unitPrice = Number(item.price || 0);
                    const lineTotal =
                      item.lineTotal !== undefined
                        ? Number(item.lineTotal)
                        : unitPrice * item.quantity;
                    return (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100">
                              {item.thumbnail ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.thumbnail}
                                  alt={item.title}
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
                            <div>
                              <p className="text-xs font-semibold text-neutral-900">
                                {item.title}
                                {item.size && (
                                  <span className="ml-2 inline-block rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 font-mono text-[10px] uppercase text-neutral-700">
                                    Size: {item.size}
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-[11px] text-neutral-500">
                                Product ID: #{item.productId}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-neutral-800 tabular-nums">
                          {formatUsd(unitPrice)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-neutral-800 tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-neutral-900 tabular-nums">
                          {formatUsd(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="border-b border-neutral-100 pb-3 text-xs font-bold uppercase tracking-wider text-neutral-700">
              Order Summary
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-neutral-600">Subtotal</dt>
                <dd className="font-mono text-neutral-900 tabular-nums">
                  {formatUsd(order.subtotal)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-neutral-600">Shipping Fee</dt>
                <dd className="font-mono text-neutral-900 tabular-nums">
                  {Number(order.shippingCost || 0) === 0
                    ? "Free ($0.00)"
                    : formatUsd(order.shippingCost)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-neutral-600">Tax</dt>
                <dd className="font-mono text-neutral-900 tabular-nums">
                  {formatUsd(order.tax)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-neutral-100 pt-3 text-base font-bold">
                <dt className="text-neutral-900">Total (USD)</dt>
                <dd className="font-mono text-neutral-900 tabular-nums">
                  {formatUsd(totalUsd)}
                </dd>
              </div>
              <div className="flex items-center justify-between text-xs text-neutral-600">
                <dt>Total (KHR)</dt>
                <dd className="font-mono tabular-nums">
                  {totalKhr.toLocaleString("en-US")} KHR
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <section className="space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="border-b border-neutral-100 pb-3 text-xs font-bold uppercase tracking-wider text-neutral-700">
              Customer &amp; Shipping
            </h2>
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Full Name
                </p>
                <p className="mt-0.5 font-semibold text-neutral-900">
                  {order.customer?.name || "-"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Email
                </p>
                <p className="mt-0.5 break-all font-mono text-xs text-neutral-800">
                  {order.customer?.email || "-"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Phone Number
                </p>
                <p className="mt-0.5 font-mono text-xs text-neutral-800">
                  {order.customer?.phone || "-"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Shipping Address
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-neutral-800">
                  {shippingAddress || "-"}
                </p>
              </div>
              {order.customer?.orderNotes && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Order Notes
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-neutral-600">
                    {order.customer.orderNotes}
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="border-b border-neutral-100 pb-3 text-xs font-bold uppercase tracking-wider text-neutral-700">
              Payment Details
            </h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-600">Method</span>
                <span className="font-semibold text-neutral-900">
                  {formatPaymentMethodLabel(
                    order.payment?.method || order.customer?.paymentMethod
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-neutral-600">Provider</span>
                <span className="font-mono text-neutral-800">
                  {order.payment?.provider || "-"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-neutral-600">Payment Status</span>
                <AdminStatusBadge
                  size="sm"
                  status={order.payment?.status || order.paymentStatus || "pending"}
                />
              </div>
              {order.payment?.khqrMd5 && (
                <div className="border-t border-neutral-100 pt-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    KHQR MD5
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-neutral-800">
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
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-neutral-300 bg-white px-5 text-xs font-semibold text-neutral-900 shadow-xs transition-colors hover:border-[#0E0E12] hover:bg-neutral-50"
          >
            Open Customer Invoice ↗
          </Link>
        </aside>
      </div>
    </div>
  );
}

"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ApiError, lookupOrder } from "@/lib/api";
import { toKhr } from "@/lib/cambodiaLocations";
import { getOrderTimeline } from "@/lib/orderTracking";
import type { CreateOrderResponse } from "@/types";

function getStatusLabel(status?: string): string {
  switch (status) {
    case "paid":
      return "Paid";
    case "processing":
    case "confirmed":
      return "Processing";
    case "shipped":
    case "out_for_delivery":
      return "Shipped";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled";
    default:
      return "Pending Payment";
  }
}

function OrderTrackContent() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") || "";

  const [orderCode, setOrderCode] = useState(initialCode);
  const [contact, setContact] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateOrderResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedCode = orderCode.trim();
    const trimmedContact = contact.trim();
    if (!trimmedCode || !trimmedContact) {
      setError("Enter both your order reference and the email or phone used at checkout.");
      return;
    }

    setIsLoading(true);
    try {
      const response = await lookupOrder(trimmedCode, trimmedContact);
      setResult(response);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to look up your order right now. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const order = result?.order ?? null;
  const token = result?.receiptToken || "";
  const isCancelled = order?.status === "cancelled";
  const isPendingKhqr =
    order !== null &&
    order.customer.paymentMethod === "khqr" &&
    order.paymentStatus !== "paid" &&
    !isCancelled &&
    order.paymentStatus !== "expired";
  const timeline = order ? getOrderTimeline(order) : null;
  const invoiceHref = order
    ? token
      ? `/invoice/${order.id}?token=${encodeURIComponent(token)}`
      : `/invoice/${order.id}`
    : "/catalog";

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="text-center mb-8">
        <span className="type-label text-xs uppercase tracking-widest text-ink-soft">
          Order Lookup
        </span>
        <h1 className="type-display mt-2 text-3xl text-ink sm:text-4xl">
          Track Your Order
        </h1>
        <p className="mt-2 text-xs font-mono text-ink-soft max-w-md mx-auto leading-relaxed">
          Check live fulfillment status or resume a pending KHQR payment using
          your order reference and checkout email or phone number.
        </p>
      </div>

      <div className="border border-border bg-paper p-6 sm:p-8 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="track-order-code"
                className="type-label block text-xs uppercase tracking-wider text-ink mb-1.5"
              >
                Order Reference
              </label>
              <input
                id="track-order-code"
                type="text"
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                placeholder="e.g. ORD-20261228-ABC123"
                autoComplete="off"
                className="min-h-[44px] w-full border border-border bg-canvas px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/50 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 font-mono uppercase"
              />
            </div>

            <div>
              <label
                htmlFor="track-order-contact"
                className="type-label block text-xs uppercase tracking-wider text-ink mb-1.5"
              >
                Email or Phone Number
              </label>
              <input
                id="track-order-contact"
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="e.g. sophea@example.com or 012 345 678"
                autoComplete="email"
                className="min-h-[44px] w-full border border-border bg-canvas px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/50 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="type-label min-h-[44px] w-full bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
          >
            {isLoading ? "Looking up order..." : "Find Order"}
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-5 border border-ctrl-red/40 bg-ctrl-red/10 px-4 py-3 text-xs font-mono text-ctrl-red"
          >
            {error}
          </div>
        )}

        {!order && !error && !isLoading && (
          <div className="mt-6 border-t border-border pt-5 text-xs font-mono text-ink-soft space-y-1">
            <p className="text-ink font-semibold uppercase tracking-wider text-[11px]">
              Where to find your reference
            </p>
            <p>
              Your order code starts with <strong className="text-ink">ORD-</strong>{" "}
              and appears on your checkout receipt and downloaded invoice.
            </p>
          </div>
        )}
      </div>

      {order && (
        <div className="mt-8 border border-border bg-paper shadow-sm overflow-hidden">
          <div className="border-b-2 border-ink p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <span className="type-label text-[10px] uppercase tracking-widest text-ink-soft block">
                Order Reference
              </span>
              <h2 className="font-mono text-lg font-bold text-ink mt-0.5">
                {order.id}
              </h2>
              <p className="text-[11px] font-mono text-ink-soft mt-1">
                Placed{" "}
                {new Date(order.createdAt).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {order.trackingNumber ? ` · Tracking: ${order.trackingNumber}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`border px-2.5 py-1 text-[11px] font-mono font-bold uppercase tracking-wider ${
                  isCancelled
                    ? "border-ctrl-red/40 bg-ctrl-red/10 text-ctrl-red"
                    : order.paymentStatus === "paid" || order.status === "delivered"
                      ? "border-sage/40 bg-sage/10 text-sage"
                      : "border-border-strong bg-surface text-ink"
                }`}
              >
                {getStatusLabel(order.status)}
              </span>
            </div>
          </div>

          <div className="border-b border-border p-6 bg-canvas/40 space-y-3">
            {isCancelled ? (
              <div className="border border-ctrl-red/30 bg-ctrl-red/5 p-4 text-xs font-mono text-ctrl-red">
                {order.paymentStatus === "expired"
                  ? "This KHQR payment window expired and reserved stock was released."
                  : order.paymentStatus === "refunded"
                    ? "This order was cancelled and its payment has been marked refunded."
                    : "This order has been cancelled."}
              </div>
            ) : timeline ? (
              <>
                <ol
                  aria-label="Order progress"
                  className={`grid gap-3 ${
                    timeline.isCod
                      ? "grid-cols-1 sm:grid-cols-3"
                      : "grid-cols-2 sm:grid-cols-5"
                  }`}
                >
                  {timeline.steps.map((step, index) => {
                    const isComplete = index <= timeline.activeStepIndex;
                    const isCurrent = index === timeline.activeStepIndex;
                    return (
                      <li
                        key={step.key}
                        className={`border p-3 text-center font-mono ${
                          isCurrent
                            ? "border-ink bg-ink text-paper"
                            : isComplete
                              ? "border-sage/40 bg-sage/10 text-sage"
                              : "border-border bg-paper text-ink-soft"
                        }`}
                      >
                        <span className="block text-[10px] opacity-75">
                          0{index + 1}
                        </span>
                        <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wide">
                          {step.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {timeline.isCod && (
                  <p className="text-[11px] font-mono text-ink-soft text-center">
                    {order.status === "delivered" ||
                    order.paymentStatus === "paid"
                      ? "Cash on Delivery: paid upon delivery."
                      : "Cash on Delivery: payment will be collected by the rider upon delivery."}
                  </p>
                )}
              </>
            ) : null}
          </div>

          <div className="p-6 space-y-5">
            <div>
              <h3 className="type-label text-[10px] uppercase tracking-widest text-ink-soft mb-3">
                Order Items
              </h3>
              <ul className="divide-y divide-border border-t border-b border-border">
                {order.items.map((item, idx) => (
                  <li
                    key={`${item.productId}-${item.size ?? "one"}-${idx}`}
                    className="py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">{item.title}</p>
                      <p className="font-mono text-[11px] text-ink-soft mt-0.5">
                        {item.size ? `Size: ${item.size} · ` : ""}
                        Qty: {item.quantity} × ${item.price.toFixed(2)}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-ink">
                      ${(item.price * item.quantity).toFixed(2)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="text-xs space-y-1">
                <h3 className="type-label text-[10px] uppercase tracking-widest text-ink-soft mb-2">
                  Delivery Destination
                </h3>
                <p className="font-semibold text-ink">{order.customer.name}</p>
                <p className="text-ink-soft">{order.customer.address}</p>
                <p className="font-mono text-ink-soft">
                  {order.customer.cityProvince}
                </p>
              </div>

              <div className="font-mono text-xs space-y-1.5 sm:text-right">
                <div className="flex justify-between sm:justify-end sm:gap-6 text-ink-soft">
                  <span>Subtotal</span>
                  <span className="text-ink">${order.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between sm:justify-end sm:gap-6 text-ink-soft">
                  <span>Delivery</span>
                  <span className="text-ink">
                    {order.shippingCost === 0
                      ? "FREE"
                      : `$${order.shippingCost.toFixed(2)}`}
                  </span>
                </div>
                <div className="flex justify-between sm:justify-end sm:gap-6 border-t border-border pt-2 text-sm font-bold text-ink">
                  <span>Total</span>
                  <span>
                    ${order.total.toFixed(2)} USD ({toKhr(order.total)})
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <Link
                href={invoiceHref}
                className="type-label inline-flex min-h-[44px] items-center justify-center bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors"
              >
                {isPendingKhqr
                  ? "Complete KHQR Payment & View Invoice"
                  : "Open Full Invoice & Receipt"}
              </Link>
              <Link
                href="/catalog"
                className="text-xs font-mono text-ink-soft hover:text-ink underline underline-offset-4 text-center sm:text-right"
              >
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrderTrackPage() {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 space-y-6"
          role="status"
          aria-label="Loading order tracking"
        >
          <div className="h-24 w-full animate-pulse bg-surface" />
          <div className="h-56 w-full animate-pulse border border-border bg-paper" />
        </div>
      }
    >
      <OrderTrackContent />
    </Suspense>
  );
}

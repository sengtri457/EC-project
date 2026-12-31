"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { KhqrPayload, Order } from "@/types";
import { ApiError, cancelOrder } from "@/lib/api";
import { downloadInvoice } from "@/lib/downloadInvoice";
import { formatCambodiaSubLocation, toKhr } from "@/lib/cambodiaLocations";
import OrderStepper from "@/components/OrderStepper";
import KhqrPaymentPanel from "@/components/KhqrPaymentPanel";

interface InvoiceClientProps {
  orderId: string;
  initialOrder: Order | null;
  initialKhqr?: KhqrPayload | null;
  receiptToken?: string;
  accessDenied?: boolean;
}

export default function InvoiceClient({
  orderId,
  initialOrder,
  initialKhqr = null,
  receiptToken,
  accessDenied = false,
}: InvoiceClientProps) {
  const [order, setOrder] = useState<Order | null>(initialOrder);
  const [copiedRef, setCopiedRef] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingCancel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmingCancel(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmingCancel]);

  const handleCopyReference = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      setCopiedRef(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!order) return;
    setIsCancelling(true);
    setCancelError(null);
    try {
      const res = await cancelOrder(order.id, receiptToken);
      setOrder(res.order);
      setConfirmingCancel(false);
    } catch (err) {
      setCancelError(
        err instanceof ApiError
          ? err.message
          : "Unable to cancel this order right now. Please try again."
      );
    } finally {
      setIsCancelling(false);
    }
  };

  if (accessDenied) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="border border-border bg-paper p-8 sm:p-10 shadow-sm">
          <span className="type-label text-xs uppercase tracking-widest text-ctrl-red">
            Access Restricted
          </span>
          <h1 className="type-display mt-3 text-2xl font-bold tracking-tight text-ink">
            Valid Receipt Link Required
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft font-mono max-w-sm mx-auto">
            This invoice is protected. Track your order with your checkout email or phone, sign in to your account, or open the full link from checkout.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={`/orders/track?code=${encodeURIComponent(orderId)}`}
              className="type-label inline-flex min-h-[44px] items-center justify-center bg-ink px-5 py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              Track This Order
            </Link>
            <Link
              href={`/login?redirect=${encodeURIComponent(`/invoice/${orderId}`)}`}
              className="type-label inline-flex min-h-[44px] items-center justify-center border border-ink bg-canvas px-5 py-3 text-xs uppercase tracking-widest text-ink hover:bg-paper transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              Sign In to View
            </Link>
            <Link
              href="/catalog"
              className="inline-flex min-h-[44px] items-center px-3 text-xs font-mono text-ink-soft hover:text-ink underline underline-offset-4"
            >
              Return to Catalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="border border-border bg-paper p-10 shadow-sm">
          <span className="type-label text-xs uppercase tracking-widest text-ctrl-red">
            Invoice Not Found
          </span>
          <h1 className="type-display mt-3 text-2xl font-bold tracking-tight text-ink">
            Order Reference &ldquo;{orderId}&rdquo; Not Found
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft font-mono max-w-sm mx-auto">
            We could not find this order record in the database.
          </p>
          <div className="mt-6 flex items-center justify-center gap-4">
            <Link
              href="/catalog"
              className="type-label inline-flex min-h-[44px] items-center gap-2 bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors"
            >
              <span>Explore Catalog</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const formattedDate = new Date(order.createdAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const trackingNumber = order.trackingNumber || `KH-${order.id.slice(-7)}`;
  const shippingCost =
    typeof order.shippingCost === "number" ? order.shippingCost : 0;

  const shippingName =
    order.customer.shippingMethod === "phnom_penh_express"
      ? "Phnom Penh Express (Same-Day Rider)"
      : order.customer.shippingMethod === "phnom_penh_standard"
        ? "Phnom Penh Standard (Next Day Delivery)"
        : `Provincial Delivery (${order.customer.cityProvince})`;

  const paymentMethod = order.customer.paymentMethod || "khqr";
  const isPaid = order.paymentStatus === "paid";
  const isExpired = order.paymentStatus === "expired";
  const isRefunded = order.paymentStatus === "refunded";
  const isCancelled = order.status === "cancelled";
  const isDelivered = order.status === "delivered";
  const isShipped = order.status === "shipped";
  const isClosedNegative = isExpired || isCancelled;

  const statusHeading = isExpired
    ? "Payment Window Expired"
    : isCancelled
      ? "Order Cancelled"
      : isDelivered
        ? "Order Delivered"
        : isShipped
          ? "Order Shipped"
          : isPaid || paymentMethod === "cod"
            ? "Order Confirmed"
            : "Awaiting KHQR Payment";

  const paymentBadge = isExpired
    ? {
        label: "Expired",
        color: "bg-ctrl-red/10 text-ctrl-red border-ctrl-red/40",
      }
    : isCancelled
      ? {
          label: isRefunded ? "Cancelled (Refunded)" : "Cancelled",
          color: "bg-ctrl-red/10 text-ctrl-red border-ctrl-red/40",
        }
      : isDelivered
        ? {
            label: "Delivered",
            color: "bg-sage/10 text-sage border-sage/30",
          }
        : isShipped
          ? {
              label: "Shipped",
              color: "bg-canvas text-ink border-border-strong",
            }
          : paymentMethod === "khqr"
            ? isPaid
              ? {
                  label: "Paid via KHQR",
                  color: "bg-sage/10 text-sage border-sage/30",
                }
              : {
                  label: "Awaiting KHQR Payment",
                  color: "bg-amber-500/10 text-amber-800 border-amber-500/30",
                }
            : paymentMethod === "cod"
              ? {
                  label: isPaid
                    ? "Cash on Delivery (Paid)"
                    : "Cash on Delivery (Pending)",
                  color: isPaid
                    ? "bg-sage/10 text-sage border-sage/30"
                    : "bg-amber-500/10 text-amber-800 border-amber-500/30",
                }
              : {
                  label: "Paid via Card",
                  color: "bg-sage/10 text-sage border-sage/30",
                };

  const metaStatusLabel = isExpired
    ? "Expired"
    : isRefunded
      ? "Refunded"
      : isCancelled
        ? "Cancelled"
        : isPaid
          ? "Paid"
          : paymentMethod === "cod"
            ? "Due at Delivery"
            : "Pending";

  const showPendingKhqr =
    paymentMethod === "khqr" &&
    !isPaid &&
    !isCancelled &&
    !isExpired &&
    initialKhqr !== null;

  const canCustomerCancel =
    order.status === "pending_payment" && !isCancelled && !isExpired && !isPaid;

  const subLocation = formatCambodiaSubLocation(
    order.customer.cityProvince,
    order.customer.sangkatCommune,
    order.customer.khanDistrict
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="no-print">
        <OrderStepper currentStep={3} />
      </div>

      {isClosedNegative && (
        <div
          role="alert"
          className="no-print mb-6 border border-ctrl-red/40 bg-ctrl-red/10 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <h2 className="type-label text-xs uppercase tracking-wider text-ctrl-red font-bold">
              {statusHeading}
            </h2>
            <p className="text-xs font-mono text-ink leading-relaxed">
              {isExpired
                ? "The 30-minute KHQR payment window expired and reserved inventory has been released."
                : isRefunded
                  ? "This order was cancelled and its payment has been marked refunded."
                  : "This order was cancelled and reserved inventory has been released."}
            </p>
          </div>
          <Link
            href="/catalog"
            className="type-label inline-flex min-h-[44px] shrink-0 items-center justify-center bg-ink px-5 py-2.5 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          >
            Place New Order
          </Link>
        </div>
      )}

      {showPendingKhqr && initialKhqr && (
        <div className="no-print mb-8">
          <KhqrPaymentPanel
            order={order}
            khqr={initialKhqr}
            receiptToken={receiptToken}
            onPaymentConfirmed={(updated) => {
              setOrder(updated);
            }}
            onOrderExpired={(updated) => {
              setOrder((prev) =>
                updated
                  ? updated
                  : prev
                    ? { ...prev, status: "cancelled", paymentStatus: "expired" }
                    : prev
              );
            }}
          />
        </div>
      )}

      {cancelError && (
        <div
          role="alert"
          className="no-print mb-4 border border-ctrl-red/40 bg-ctrl-red/10 px-4 py-3 text-xs font-mono text-ctrl-red"
        >
          {cancelError}
        </div>
      )}

      <div className="no-print mb-6 border border-border bg-paper p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold font-mono ${
                isClosedNegative
                  ? "bg-ctrl-red/15 text-ctrl-red"
                  : isPaid || paymentMethod === "cod" || isDelivered
                    ? "bg-sage/15 text-sage"
                    : "bg-amber-500/15 text-amber-800"
              }`}
            >
              {isClosedNegative
                ? "×"
                : isPaid || paymentMethod === "cod" || isDelivered
                  ? "✓"
                  : "…"}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="type-label text-xs uppercase tracking-wider text-ink font-semibold">
                  {statusHeading}
                </h2>
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-mono font-medium uppercase ${paymentBadge.color}`}
                >
                  {paymentBadge.label}
                </span>
              </div>
              <p className="font-mono text-xs text-ink-soft mt-0.5">
                Receipt reference <strong className="text-ink">{order.id}</strong>{" "}
                for {order.customer.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyReference(order.id)}
              className="type-label inline-flex min-h-[44px] items-center justify-center border border-border-strong bg-paper px-3.5 py-2 text-xs uppercase tracking-wider text-ink hover:border-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              {copiedRef ? "Copied Reference" : "Copy Order Reference"}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="type-label inline-flex min-h-[44px] items-center justify-center border border-border bg-canvas px-4 py-2 text-xs uppercase tracking-wider text-ink hover:border-ink hover:bg-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              Print Invoice Only
            </button>

            <button
              type="button"
              onClick={() => downloadInvoice(order)}
              className="type-label inline-flex min-h-[44px] items-center justify-center gap-1.5 bg-ink px-4 py-2 text-xs uppercase tracking-wider text-paper hover:bg-ink-soft transition-colors cursor-pointer font-semibold shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              <span>Download Invoice (.html)</span>
            </button>
          </div>
        </div>

        {canCustomerCancel && (
          <div className="border-t border-border pt-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <span className="text-ink-soft">
              Want to switch payment methods or update items?
            </span>
            {!confirmingCancel ? (
              <button
                type="button"
                onClick={() => {
                  setCancelError(null);
                  setConfirmingCancel(true);
                }}
                className="min-h-[44px] border border-ctrl-red/60 px-4 py-2 text-xs font-mono text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                Cancel Unpaid Order
              </button>
            ) : (
              <div
                role="group"
                aria-label="Confirm cancelling order"
                className="flex flex-wrap items-center gap-2"
              >
                <span className="text-ink font-semibold">
                  Release reserved stock?
                </span>
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => void handleConfirmCancel()}
                  className="min-h-[44px] bg-ctrl-red px-4 py-2 text-xs font-mono font-semibold text-paper hover:bg-terracotta-dark transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  {isCancelling ? "Cancelling..." : "Confirm Cancel"}
                </button>
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => setConfirmingCancel(false)}
                  className="min-h-[44px] border border-border-strong bg-paper px-4 py-2 text-xs font-mono text-ink hover:border-ink transition-colors cursor-pointer disabled:opacity-50"
                >
                  Keep Order
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="printable-invoice-card border border-border bg-paper shadow-sm overflow-hidden">
        <div className="border-b-2 border-ink p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 bg-paper">
          <div className="flex items-center gap-4">
            <div className="relative h-12 w-14 shrink-0 bg-canvas/60 p-1 border border-border flex items-center justify-center">
              <Image
                src="/images/logoDevs.png"
                alt="ClothesDev Logo"
                fill
                sizes="56px"
                className="object-contain p-1"
                priority
              />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="type-display text-2xl font-bold tracking-tight text-ink">
                  ClothesDev
                </span>
              </div>
              <p className="text-xs text-ink-soft tracking-wide font-mono mt-0.5">
                Official Commercial Invoice &bull; Phnom Penh, Cambodia
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right font-mono text-xs">
            <span className="text-[10px] uppercase tracking-widest text-ink-soft block">
              Invoice Reference
            </span>
            <span className="text-sm font-bold text-ink mt-0.5 block">
              {order.id}
            </span>
            <span className="text-ink-soft mt-1 block">{formattedDate}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 border-b border-border bg-canvas/30 divide-y md:divide-y-0 divide-x divide-border">
          <div className="p-4">
            <span className="type-label text-[10px] uppercase tracking-wider text-ink-soft block">
              Courier Tracking
            </span>
            <span className="text-xs font-mono font-semibold text-ink mt-0.5 block">
              {trackingNumber}
            </span>
          </div>
          <div className="p-4">
            <span className="type-label text-[10px] uppercase tracking-wider text-ink-soft block">
              Delivery Method
            </span>
            <span className="text-xs font-medium text-ink mt-0.5 block truncate">
              {shippingName.split("(")[0]}
            </span>
          </div>
          <div className="p-4">
            <span className="type-label text-[10px] uppercase tracking-wider text-ink-soft block">
              Payment Method
            </span>
            <span className="text-xs font-medium text-ink mt-0.5 block uppercase">
              {paymentMethod === "khqr"
                ? "KHQR (Bakong / ABA)"
                : paymentMethod === "cod"
                  ? "Cash on Delivery"
                  : "Card Payment"}
            </span>
          </div>
          <div className="p-4">
            <span className="type-label text-[10px] uppercase tracking-wider text-ink-soft block">
              Order / Payment
            </span>
            <span className="text-xs font-semibold text-ink mt-0.5 inline-flex items-center gap-1 font-mono uppercase">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isClosedNegative
                    ? "bg-ctrl-red"
                    : isPaid
                      ? "bg-sage"
                      : "bg-amber-500"
                }`}
              />
              {metaStatusLabel}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 border-b border-border divide-y md:divide-y-0 md:divide-x divide-border p-6 sm:p-8 gap-6 md:gap-8">
          <div>
            <span className="type-label text-[10px] uppercase tracking-widest text-ink-soft block mb-2">
              Deliver To (Recipient)
            </span>
            <p className="text-sm font-bold text-ink">{order.customer.name}</p>
            <p className="text-xs text-ink-soft mt-1 leading-relaxed">
              {order.customer.streetAddress || order.customer.address}
            </p>
            {subLocation && (
              <p className="text-xs text-ink-soft">{subLocation}</p>
            )}
            <p className="text-xs text-ink-soft">
              {order.customer.cityProvince || "Phnom Penh"}, Cambodia
            </p>
            {order.customer.landmark && (
              <p className="text-[11px] text-ink-soft font-mono mt-1 italic">
                Landmark: &ldquo;{order.customer.landmark}&rdquo;
              </p>
            )}
          </div>

          <div>
            <span className="type-label text-[10px] uppercase tracking-widest text-ink-soft block mb-2">
              Courier Contact &amp; Coordination
            </span>
            <p className="text-xs font-mono text-ink">
              Phone: <strong>{order.customer.phone}</strong>
            </p>
            {order.customer.telegram && (
              <p className="text-xs font-mono text-ink mt-1">
                Telegram:{" "}
                <strong className="text-ctrl-red">
                  {order.customer.telegram}
                </strong>
              </p>
            )}
            {order.customer.email && (
              <p className="text-xs text-ink-soft mt-1">
                Email: {order.customer.email}
              </p>
            )}
            {order.customer.orderNotes && (
              <div className="mt-3 border border-border bg-canvas p-2.5 text-[11px] font-mono text-ink-soft">
                <span className="font-semibold text-ink">Customer Notes:</span>{" "}
                &ldquo;{order.customer.orderNotes}&rdquo;
              </div>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <span className="type-label text-[10px] uppercase tracking-widest text-ink-soft block mb-3">
            Itemized Order Slip
          </span>

          <div className="overflow-x-auto scrollbar-none">
            <table className="w-full text-left text-xs min-w-[460px]">
              <thead className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-ink-soft bg-canvas/30">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">SKU</th>
                  <th className="py-2.5 px-4 font-semibold">Item Description</th>
                  <th className="py-2.5 px-4 text-center font-semibold">Qty</th>
                  <th className="py-2.5 px-4 text-right font-semibold">
                    Unit Price
                  </th>
                  <th className="py-2.5 px-4 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {order.items.map((item, idx) => (
                  <tr
                    key={`${item.productId}-${idx}`}
                    className="hover:bg-canvas/20 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-ink-soft text-[11px]">
                      CLO-{item.productId.toString().padStart(4, "0")}
                    </td>
                    <td className="py-3 px-4 font-medium text-ink">
                      <span>{item.title}</span>
                      {item.size && (
                        <span className="ml-2 inline-block border border-border bg-canvas px-1.5 py-0.5 text-[10px] font-mono uppercase text-ink-soft">
                          Size: {item.size}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center text-ink-soft font-mono">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-4 text-right text-ink-soft font-mono">
                      ${item.price.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-ink font-mono">
                      ${(item.price * item.quantity).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 border-t border-border pt-6 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6">
            <div className="text-xs font-mono text-ink-soft max-w-sm space-y-1">
              <p className="font-semibold text-ink text-[11px] uppercase tracking-wider">
                Certified Store Invoice
              </p>
              <p className="text-[11px] leading-relaxed">
                Thank you for your order. For assistance or exchange inquiries,
                reach our team via Telegram or telephone.
              </p>
              <p className="text-[10px] text-ink-soft pt-1">
                ClothesDev &bull; Contact: 012 345 678 &bull; Telegram:
                @clothescambodia
              </p>
            </div>

            <div className="w-full sm:w-80 space-y-2 text-xs font-mono">
              <div className="flex justify-between text-ink-soft">
                <span>Subtotal</span>
                <span className="text-ink">${order.subtotal.toFixed(2)} USD</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>Delivery Fee</span>
                <span className="text-ink">
                  {shippingCost === 0
                    ? "FREE"
                    : `$${shippingCost.toFixed(2)} USD`}
                </span>
              </div>
              <div className="border-t-2 border-ink pt-3 flex justify-between items-baseline">
                <div>
                  <span className="font-sans font-bold uppercase tracking-wider text-ink text-xs block">
                    Total Amount
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    ≈ {toKhr(order.total)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="type-display text-2xl font-bold text-ink">
                    ${order.total.toFixed(2)}
                  </span>
                  <span className="block text-[10px] font-mono text-ink-soft">
                    USD
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="no-print border-t border-border bg-canvas/30 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <Link
            href="/catalog"
            className="type-label inline-flex min-h-[44px] items-center gap-1.5 text-xs text-ink hover:text-ctrl-red transition-colors underline underline-offset-4"
          >
            &larr; Continue Shopping
          </Link>

          <div className="text-[11px] font-mono text-ink-soft">
            ClothesDev &bull; Phnom Penh, Cambodia
          </div>
        </div>
      </div>
    </div>
  );
}

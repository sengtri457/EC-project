"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { KhqrPayload, Order } from "@/types";
import { downloadInvoice } from "@/lib/downloadInvoice";
import { toKhr } from "@/lib/cambodiaLocations";
import { useCart } from "@/context/CartContext";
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
  const { removeSelectedItems } = useCart();

  if (accessDenied) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="border border-border bg-paper p-10 shadow-sm">
          <span className="type-label text-xs uppercase tracking-widest text-ctrl-red">
            Access Restricted
          </span>
          <h1 className="type-display mt-3 text-2xl font-bold tracking-tight text-ink">
            Valid Receipt Link Required
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft font-mono max-w-sm mx-auto">
            This invoice is protected. Open the full confirmation link provided at checkout or sign in as an administrator.
          </p>
          <div className="mt-6 flex items-center justify-center gap-4">
            <Link
              href="/catalog"
              className="type-label inline-flex items-center gap-2 bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors"
            >
              <span>Return to Catalog</span>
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
              className="type-label inline-flex items-center gap-2 bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors"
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

  const isPaid = order.paymentStatus === "paid";
  const paymentMethod = order.customer.paymentMethod || "khqr";

  const paymentBadge =
    paymentMethod === "khqr"
      ? isPaid
        ? {
            label: "Paid via KHQR",
            color: "bg-forest/10 text-forest border-forest/30",
          }
        : {
            label: "Awaiting KHQR Payment",
            color: "bg-amber-500/10 text-amber-700 border-amber-500/30",
          }
      : paymentMethod === "cod"
        ? {
            label: "Cash on Delivery (Pending)",
            color: "bg-amber-500/10 text-amber-700 border-amber-500/30",
          }
        : {
            label: "Paid via Card",
            color: "bg-forest/10 text-forest border-forest/30",
          };

  const isCancelled = order.status === "cancelled";
  const isExpired = order.paymentStatus === "expired";
  const showPendingKhqr =
    paymentMethod === "khqr" &&
    !isPaid &&
    !isCancelled &&
    !isExpired &&
    initialKhqr !== null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="no-print">
        <OrderStepper currentStep={3} />
      </div>

      {showPendingKhqr && initialKhqr && (
        <div className="no-print mb-8">
          <KhqrPaymentPanel
            order={order}
            khqr={initialKhqr}
            receiptToken={receiptToken}
            onPaymentConfirmed={(updated) => {
              setOrder(updated);
              removeSelectedItems();
            }}
          />
        </div>
      )}

      <div className="no-print mb-6 border border-border bg-paper p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest/10 text-forest text-xs font-bold font-mono">
            {isPaid || paymentMethod === "cod" ? "✓" : "…"}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="type-label text-xs uppercase tracking-wider text-ink font-semibold">
                {isPaid || paymentMethod === "cod"
                  ? "Order Confirmed"
                  : "Order Saved"}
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

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="type-label inline-flex items-center justify-center border border-border bg-canvas px-4 py-2 text-xs uppercase tracking-wider text-ink hover:border-ink hover:bg-paper transition-colors cursor-pointer"
          >
            Print Invoice Only
          </button>

          <button
            type="button"
            onClick={() => downloadInvoice(order)}
            className="type-label inline-flex items-center justify-center gap-1.5 bg-ink px-4 py-2 text-xs uppercase tracking-wider text-paper hover:bg-ink-soft transition-colors cursor-pointer font-semibold shadow-xs"
          >
            <span>Download Invoice (.html)</span>
          </button>
        </div>
      </div>

      <div className="printable-invoice-card border border-border bg-paper shadow-sm overflow-hidden">
        <div className="border-b-2 border-ink p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 bg-paper">
          <div className="flex items-center gap-4">
            <div className="relative h-12 w-14 shrink-0 bg-canvas/60 p-1 border border-border flex items-center justify-center">
              <Image
                src="/images/logoDevs.png"
                alt="Clothes Brand Logo"
                fill
                sizes="56px"
                className="object-contain p-1"
                priority
              />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="type-display text-2xl font-bold tracking-tight text-ink">
                  Clothes
                  <span className="text-xs align-super font-sans text-ink-soft">
                    ™
                  </span>
                </span>
                <span className="text-xs font-mono tracking-widest text-ink-soft uppercase">
                  Apparel Co.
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
                  isPaid ? "bg-forest" : "bg-amber-500"
                }`}
              />
              {isPaid
                ? "Paid"
                : paymentMethod === "cod"
                  ? "Due at Delivery"
                  : "Pending"}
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
            {order.customer.sangkatCommune && (
              <p className="text-xs text-ink-soft">
                Sangkat {order.customer.sangkatCommune}
                {order.customer.khanDistrict
                  ? `, Khan ${order.customer.khanDistrict}`
                  : ""}
              </p>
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
                Clothes™ Cambodia &bull; Contact: 012 345 678 &bull; Telegram:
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
            className="type-label inline-flex items-center gap-1.5 text-xs text-ink hover:text-ctrl-red transition-colors underline underline-offset-4"
          >
            &larr; Continue Shopping
          </Link>

          <div className="text-[11px] font-mono text-ink-soft">
            Clothes™ Apparel Co. &bull; Phnom Penh, Cambodia
          </div>
        </div>
      </div>
    </div>
  );
}

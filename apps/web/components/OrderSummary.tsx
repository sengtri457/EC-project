import Link from "next/link";
import { toKhr } from "@/lib/cambodiaLocations";
import {
  calculateOrderTotals,
  FREE_PP_SHIPPING_THRESHOLD,
} from "@/lib/pricing";

interface OrderSummaryProps {
  subtotal: number;
  tax: number;
  total: number;
  itemCount: number;
  showCheckoutButton?: boolean;
  disabledCheckout?: boolean;
  disabledReason?: string;
}

export default function OrderSummary({
  subtotal,
  tax,
  itemCount,
  showCheckoutButton = false,
  disabledCheckout = false,
  disabledReason,
}: OrderSummaryProps) {
  const progressPercent =
    subtotal > 0
      ? Math.min(100, Math.round((subtotal / FREE_PP_SHIPPING_THRESHOLD) * 100))
      : 0;

  const totals =
    subtotal > 0
      ? calculateOrderTotals(subtotal, "phnom_penh_express", "Phnom Penh")
      : { subtotal: 0, shippingCost: 0, tax: 0, total: 0, totalKhr: 0 };

  const isDisabled = disabledCheckout || itemCount === 0;
  const disabledLabel =
    itemCount === 0
      ? "Select Items to Checkout"
      : disabledReason || "Resolve Inventory Issues";

  return (
    <div className="border border-border bg-paper p-6 shadow-sm">
      <h2 className="type-label text-base text-ink">Order Summary</h2>

      <div className="mt-4 border border-border bg-backdrop p-3.5">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="font-mono text-ink">
            {subtotal >= FREE_PP_SHIPPING_THRESHOLD ? (
              <span className="text-forest font-semibold flex items-center gap-1">
                <span>✓</span> Free Phnom Penh Delivery Unlocked
              </span>
            ) : subtotal > 0 ? (
              <span>
                Add{" "}
                <span className="font-bold text-ctrl-red font-mono">
                  ${(FREE_PP_SHIPPING_THRESHOLD - subtotal).toFixed(2)}
                </span>{" "}
                for free Phnom Penh delivery
              </span>
            ) : (
              <span className="text-ink-soft">
                Free Phnom Penh delivery on orders ${FREE_PP_SHIPPING_THRESHOLD.toFixed(2)}+
              </span>
            )}
          </span>
          <span className="text-[11px] font-mono font-semibold text-ink-soft">
            {progressPercent}%
          </span>
        </div>
        <div className="mt-2 h-1 w-full overflow-hidden bg-border-strong">
          <div
            className="h-full bg-ink transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <div className="mt-5 space-y-3 text-xs font-mono">
        <div className="flex justify-between text-ink-soft">
          <span>
            Subtotal ({itemCount} {itemCount === 1 ? "piece" : "pieces"})
          </span>
          <span className="font-semibold text-ink">${subtotal.toFixed(2)}</span>
        </div>

        <div className="flex justify-between text-ink-soft">
          <span>VAT (Included)</span>
          <span className="font-semibold text-ink">${tax.toFixed(2)}</span>
        </div>

        <div className="flex justify-between text-ink-soft">
          <span>Phnom Penh Express (est.)</span>
          <span className="font-semibold text-ink">
            {subtotal === 0
              ? "$0.00"
              : totals.shippingCost === 0
                ? "FREE"
                : `$${totals.shippingCost.toFixed(2)}`}
          </span>
        </div>

        <div className="border-t border-border pt-3">
          <div className="flex justify-between text-sm">
            <span className="type-label text-sm text-ink">Estimated Total</span>
            <span className="font-mono font-bold text-ink text-base">
              ${totals.total.toFixed(2)} USD
            </span>
          </div>
          <p className="mt-1 text-[11px] text-ink-soft">
            ≈ {toKhr(totals.total)} · PP Standard $1.00 / Provincial $2.50 at checkout
          </p>
        </div>
      </div>

      {showCheckoutButton && (
        <div className="mt-6">
          {isDisabled ? (
            <button
              type="button"
              disabled
              className="type-label flex min-h-[44px] h-13 w-full items-center justify-center bg-border py-3.5 text-center text-xs uppercase tracking-widest text-ink-soft/70 cursor-not-allowed select-none font-semibold"
            >
              <span>{disabledLabel}</span>
            </button>
          ) : (
            <Link
              href="/checkout"
              className="type-label flex h-13 w-full items-center justify-center bg-ink py-3.5 text-center text-xs text-paper uppercase tracking-widest shadow-sm transition-all hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              <span>Proceed to Checkout ({itemCount})</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

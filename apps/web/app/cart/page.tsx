"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { getCartLineKey } from "@/lib/cartKey";
import { validateCart } from "@/lib/api";
import type { CartValidationItem } from "@/types";
import CartItemRow from "@/components/CartItemRow";
import OrderSummary from "@/components/OrderSummary";
import OrderStepper from "@/components/OrderStepper";

export default function CartPage() {
  const {
    items,
    isLoaded,
    itemCount,
    clearCart,
    selectedItemCount,
    selectedSubtotal,
    selectedTax,
    selectedTotal,
    isAllSelected,
    toggleSelectAll,
  } = useCart();

  const [validationMap, setValidationMap] = useState<
    Record<string, CartValidationItem>
  >({});

  const cartSignature = items
    .map((item) => `${item.productId}:${item.size ?? ""}:${item.quantity}`)
    .join("|");

  useEffect(() => {
    if (!isLoaded || items.length === 0) {
      return;
    }

    let cancelled = false;
    const payload = items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      size: item.size,
    }));

    validateCart(payload)
      .then((res) => {
        if (cancelled) return;
        const nextMap: Record<string, CartValidationItem> = {};
        for (const entry of res.items) {
          if (entry.productId !== null) {
            nextMap[getCartLineKey(entry.productId, entry.size ?? undefined)] =
              entry;
          }
        }
        setValidationMap(nextMap);
      })
      .catch(() => {
        if (!cancelled) {
          setValidationMap({});
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, cartSignature]);

  const unavailableIssues: string[] = [];
  const priceNotices: string[] = [];
  let hasSelectedUnavailable = false;

  for (const item of items) {
    const key = getCartLineKey(item.productId, item.size);
    const result = validationMap[key];
    if (!result) continue;

    const label = item.size ? `${item.title} (Size ${item.size})` : item.title;
    if (!result.available) {
      if (item.selected !== false) {
        hasSelectedUnavailable = true;
      }
      if (result.reason === "insufficient_stock") {
        unavailableIssues.push(
          `${label}: only ${result.availableStock} left in stock (you selected ${item.quantity}).`
        );
      } else if (result.reason === "invalid_size") {
        unavailableIssues.push(
          `${label}: selected size is no longer available. Please remove and re-select a size.`
        );
      } else {
        unavailableIssues.push(
          `${label}: no longer available for purchase. Please remove it from your bag.`
        );
      }
    } else if (
      result.livePrice !== null &&
      Math.abs(result.livePrice - item.price) > 0.009
    ) {
      priceNotices.push(
        `${label}: live price is now $${result.livePrice.toFixed(2)} (bag showed $${item.price.toFixed(2)}). Checkout will use the live price.`
      );
    }
  }

  if (!isLoaded) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-7xl items-center justify-center px-4 py-16">
        <div className="flex flex-col items-center gap-3 text-ink-soft">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
          <p className="text-xs font-mono uppercase tracking-wider">Loading shopping bag...</p>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6">
        <div className="flex min-h-[50vh] flex-col items-center justify-center border border-border bg-paper p-10 text-center shadow-sm">
          <span className="type-label text-xs uppercase tracking-widest text-ink-soft">
            Bag Empty
          </span>
          <h1 className="type-display mt-4 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Your Shopping Bag is Empty
          </h1>
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-ink-soft">
            You have not added any items yet. Browse our full catalog to discover new arrivals and essentials.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/catalog"
              className="type-label inline-flex items-center gap-2 bg-ink px-7 py-3.5 text-xs text-paper uppercase tracking-widest transition-all hover:bg-ink-soft shadow-sm"
            >
              <span>Explore The Catalog</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Progress Stepper */}
      <OrderStepper currentStep={1} />

      {/* Title Bar */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-baseline sm:justify-between border-b-2 border-ink pb-5">
        <div>
          <span className="type-label text-xs uppercase tracking-widest text-ink-soft block">
            Step 1 of 3
          </span>
          <h1 className="type-display text-3xl text-ink sm:text-4xl font-semibold">
            Review Shopping Bag
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs font-mono">
          {/* Select All Toggle */}
          <label className="flex items-center gap-2 cursor-pointer select-none py-1 text-ink hover:text-ctrl-red transition-colors">
            <input
              type="checkbox"
              checked={isAllSelected}
              onChange={(e) => toggleSelectAll(e.target.checked)}
              className="h-4 w-4 rounded-none accent-ink cursor-pointer"
            />
            <span className="font-semibold">
              Select All ({selectedItemCount}/{itemCount} pieces)
            </span>
          </label>

          <span className="hidden sm:inline text-border">|</span>

          <button
            onClick={clearCart}
            className="font-medium text-ink-soft hover:text-ctrl-red transition-colors underline underline-offset-2 cursor-pointer"
          >
            Clear all
          </button>
        </div>
      </div>

      {(unavailableIssues.length > 0 || priceNotices.length > 0) && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 p-4 text-xs font-mono text-ink space-y-2"
        >
          {unavailableIssues.length > 0 && (
            <div className="space-y-1">
              <p className="font-bold uppercase tracking-wider text-ctrl-red">
                Inventory Update Required
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-ink">
                {unavailableIssues.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
              <p className="text-[11px] text-ink-soft">
                Adjust quantities or remove unavailable pieces before proceeding
                to checkout.
              </p>
            </div>
          )}
          {priceNotices.length > 0 && (
            <div className="space-y-1">
              <p className="font-bold uppercase tracking-wider text-ink">
                Price Updated
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-ink-soft">
                {priceNotices.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Item Rows */}
        <div className="space-y-4 lg:col-span-8">
          {items.map((item) => (
            <CartItemRow
              key={getCartLineKey(item.productId, item.size)}
              item={item}
            />
          ))}

          <div className="pt-6 flex items-center justify-between border-t border-border">
            <Link
              href="/catalog"
              className="type-label inline-flex items-center gap-1.5 text-xs text-ink hover:text-ctrl-red transition-colors underline underline-offset-4 decoration-ctrl-red"
            >
              <span>&larr; Back to Catalog</span>
            </Link>

            <span className="text-[11px] text-ink-soft font-mono">
              ClothesDev Cambodia Delivery
            </span>
          </div>
        </div>

        {/* Sidebar */}
        <div className="lg:col-span-4">
          <OrderSummary
            subtotal={selectedSubtotal}
            tax={selectedTax}
            total={selectedTotal}
            itemCount={selectedItemCount}
            showCheckoutButton
            disabledCheckout={selectedItemCount === 0 || hasSelectedUnavailable}
          />
        </div>
      </div>
    </div>
  );
}

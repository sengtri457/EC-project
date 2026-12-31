"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { getCartLineKey } from "@/lib/cartKey";
import {
  buildValidationMap,
  detectPriceChanges,
  formatCartValidationIssue,
  getCartValidationSignature,
  type PriceChangeRecord,
} from "@/lib/cartValidation";
import { validateCart } from "@/lib/api";
import type { CartValidationItem } from "@/types";
import CartItemRow from "@/components/CartItemRow";
import OrderSummary from "@/components/OrderSummary";
import OrderStepper from "@/components/OrderStepper";

type ValidationState = {
  signature: string;
  attempt: number;
  map: Record<string, CartValidationItem>;
  error: string | null;
};

export default function CartPage() {
  const {
    items,
    isLoaded,
    itemCount,
    clearCart,
    syncValidation,
    selectedItemCount,
    selectedSubtotal,
    selectedTax,
    selectedTotal,
    isAllSelected,
    toggleSelectAll,
  } = useCart();

  const [validationAttempt, setValidationAttempt] = useState(0);
  const [validationState, setValidationState] = useState<ValidationState>({
    signature: "",
    attempt: 0,
    map: {},
    error: null,
  });
  const [priceChanges, setPriceChanges] = useState<
    Record<string, PriceChangeRecord>
  >({});
  const [confirmingClear, setConfirmingClear] = useState(false);

  const latestItemsRef = useRef(items);
  useEffect(() => {
    latestItemsRef.current = items;
  }, [items]);

  const cartSignature = getCartValidationSignature(items);

  useEffect(() => {
    if (!isLoaded || !cartSignature) {
      return;
    }

    let cancelled = false;
    const snapshot = latestItemsRef.current;
    const payload = snapshot.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      size: item.size,
    }));

    validateCart(payload)
      .then((res) => {
        if (cancelled) return;
        const nextMap = buildValidationMap(res.items);
        setPriceChanges((prev) => detectPriceChanges(snapshot, nextMap, prev));
        syncValidation(res.items);
        setValidationState({
          signature: cartSignature,
          attempt: validationAttempt,
          map: nextMap,
          error: null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setValidationState({
          signature: cartSignature,
          attempt: validationAttempt,
          map: {},
          error:
            err instanceof Error
              ? err.message
              : "Could not verify live stock and prices. Please try again.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, cartSignature, validationAttempt, syncValidation]);

  useEffect(() => {
    if (!confirmingClear) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmingClear(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmingClear]);

  const isValidationCurrent =
    validationState.signature === cartSignature &&
    validationState.attempt === validationAttempt;
  const isValidating = isLoaded && items.length > 0 && !isValidationCurrent;
  const validationMap = isValidationCurrent ? validationState.map : {};
  const validationError = isValidationCurrent ? validationState.error : null;

  const unavailableIssues: string[] = [];
  const priceNotices: string[] = [];
  let hasSelectedUnavailable = false;

  for (const item of items) {
    const key = getCartLineKey(item.productId, item.size);
    const result = validationMap[key];
    const label = item.size ? `${item.title} (Size ${item.size})` : item.title;

    if (result && !result.available) {
      if (item.selected !== false) {
        hasSelectedUnavailable = true;
      }
      unavailableIssues.push(formatCartValidationIssue(item, result));
    }

    const change = priceChanges[key];
    if (change) {
      priceNotices.push(
        `${label}: live price is now $${change.livePrice.toFixed(2)} (bag showed $${change.previousPrice.toFixed(2)}). Totals reflect the live price.`
      );
    }
  }

  if (!isLoaded) {
    return (
      <div
        className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8"
        role="status"
        aria-label="Loading shopping bag"
      >
        <div className="mx-auto h-10 w-72 max-w-full animate-pulse border border-border bg-surface" />
        <div className="border-b-2 border-border pb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="h-3 w-24 animate-pulse bg-surface" />
            <div className="h-9 w-64 max-w-full animate-pulse bg-surface" />
          </div>
          <div className="h-6 w-48 animate-pulse bg-surface" />
        </div>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-border bg-paper p-5"
              >
                <div className="flex items-center gap-4">
                  <div className="h-5 w-5 animate-pulse bg-surface" />
                  <div className="h-20 w-20 animate-pulse border border-border bg-surface" />
                  <div className="space-y-2">
                    <div className="h-4 w-44 animate-pulse bg-surface" />
                    <div className="h-3 w-28 animate-pulse bg-surface" />
                    <div className="h-3 w-32 animate-pulse bg-surface" />
                  </div>
                </div>
                <div className="flex items-center gap-5">
                  <div className="h-11 w-32 animate-pulse border border-border bg-surface" />
                  <div className="h-8 w-16 animate-pulse bg-surface" />
                </div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-4">
            <div className="border border-border bg-paper p-6 space-y-4">
              <div className="h-5 w-36 animate-pulse bg-surface" />
              <div className="h-14 w-full animate-pulse border border-border bg-surface" />
              <div className="h-4 w-full animate-pulse bg-surface" />
              <div className="h-4 w-full animate-pulse bg-surface" />
              <div className="h-4 w-3/4 animate-pulse bg-surface" />
              <div className="h-12 w-full animate-pulse bg-surface" />
            </div>
          </div>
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
              className="type-label inline-flex min-h-[44px] items-center gap-2 bg-ink px-7 py-3.5 text-xs text-paper uppercase tracking-widest transition-all hover:bg-ink-soft shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              <span>Explore The Catalog</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const disabledReason = hasSelectedUnavailable
    ? "Resolve Inventory Issues"
    : validationError
      ? "Retry Stock Check to Checkout"
      : isValidating
        ? "Checking Live Stock..."
        : undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <OrderStepper currentStep={1} />

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-baseline sm:justify-between border-b-2 border-ink pb-5">
        <div>
          <span className="type-label text-xs uppercase tracking-widest text-ink-soft block">
            Step 1 of 3
          </span>
          <h1 className="type-display text-3xl text-ink sm:text-4xl font-semibold">
            Review Shopping Bag
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:gap-5 text-xs font-mono">
          <label className="flex min-h-[44px] items-center gap-2 cursor-pointer select-none text-ink hover:text-ctrl-red transition-colors">
            <input
              type="checkbox"
              checked={isAllSelected}
              onChange={(e) => toggleSelectAll(e.target.checked)}
              className="h-4 w-4 rounded-none accent-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            />
            <span className="font-semibold">
              Select All ({selectedItemCount}/{itemCount} pieces)
            </span>
          </label>

          <span className="hidden sm:inline text-border">|</span>

          {!confirmingClear ? (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="inline-flex min-h-[44px] items-center font-medium text-ink-soft hover:text-ctrl-red transition-colors underline underline-offset-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              Clear all
            </button>
          ) : (
            <div
              role="group"
              aria-label="Confirm clearing shopping bag"
              className="flex flex-wrap items-center gap-2"
            >
              <span className="text-ink font-semibold">
                Clear {itemCount} {itemCount === 1 ? "item" : "items"}?
              </span>
              <button
                type="button"
                onClick={() => {
                  clearCart();
                  setConfirmingClear(false);
                }}
                className="min-h-[44px] bg-ctrl-red px-3 text-paper font-semibold hover:bg-terracotta-dark transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="min-h-[44px] border border-border-strong bg-paper px-3 text-ink hover:border-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 p-4 text-xs font-mono text-ink flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="font-bold uppercase tracking-wider text-ctrl-red">
              Unable to Verify Live Stock and Prices
            </p>
            <p className="text-ink">{validationError}</p>
            <p className="text-[11px] text-ink-soft">
              Checkout is paused until live inventory verification succeeds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setValidationAttempt((n) => n + 1)}
            className="min-h-[44px] shrink-0 border border-ctrl-red bg-paper px-4 py-2 text-xs font-mono font-semibold text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          >
            Retry Stock Check
          </button>
        </div>
      )}

      {unavailableIssues.length > 0 && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 p-4 text-xs font-mono text-ink space-y-1.5"
        >
          <p className="font-bold uppercase tracking-wider text-ctrl-red">
            Inventory Update Required
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-ink">
            {unavailableIssues.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
          <p className="text-[11px] text-ink-soft">
            Adjust quantities or remove unavailable pieces before proceeding to checkout.
          </p>
        </div>
      )}

      {priceNotices.length > 0 && (
        <div
          role="status"
          className="mb-6 border border-border-strong bg-canvas p-4 text-xs font-mono text-ink space-y-1"
        >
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

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {items.map((item) => {
            const lineKey = getCartLineKey(item.productId, item.size);
            return (
              <CartItemRow
                key={lineKey}
                item={item}
                validation={validationMap[lineKey]}
                previousPrice={priceChanges[lineKey]?.previousPrice}
              />
            );
          })}

          <div className="pt-6 flex items-center justify-between border-t border-border">
            <Link
              href="/catalog"
              className="type-label inline-flex min-h-[44px] items-center gap-1.5 text-xs text-ink hover:text-ctrl-red transition-colors underline underline-offset-4 decoration-ctrl-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              <span>&larr; Back to Catalog</span>
            </Link>

            <span className="text-[11px] text-ink-soft font-mono">
              ClothesDev Cambodia Delivery
            </span>
          </div>
        </div>

        <div className="lg:col-span-4">
          <OrderSummary
            subtotal={selectedSubtotal}
            tax={selectedTax}
            total={selectedTotal}
            itemCount={selectedItemCount}
            showCheckoutButton
            disabledCheckout={
              selectedItemCount === 0 ||
              isValidating ||
              Boolean(validationError) ||
              hasSelectedUnavailable
            }
            disabledReason={disabledReason}
          />
        </div>
      </div>
    </div>
  );
}

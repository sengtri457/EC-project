"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { validateCart } from "@/lib/api";
import { toKhr } from "@/lib/cambodiaLocations";
import { getCartLineKey } from "@/lib/cartKey";
import {
  buildValidationMap,
  formatRowValidationMessage,
  getCartValidationSignature,
} from "@/lib/cartValidation";
import type { CartValidationItem } from "@/types";

type DrawerValidationState = {
  signature: string;
  attempt: number;
  map: Record<string, CartValidationItem>;
  error: string | null;
};

export default function CartDrawer() {
  const {
    items,
    isLoaded,
    itemCount,
    isDrawerOpen,
    closeDrawer,
    updateQty,
    removeItem,
    toggleSelectItem,
    syncValidation,
    selectedItemCount,
    selectedSubtotal,
  } = useCart();

  const [validationAttempt, setValidationAttempt] = useState(0);
  const [validationState, setValidationState] = useState<DrawerValidationState>({
    signature: "",
    attempt: 0,
    map: {},
    error: null,
  });

  const latestItemsRef = useRef(items);
  useEffect(() => {
    latestItemsRef.current = items;
  }, [items]);

  const cartSignature = getCartValidationSignature(items);

  useEffect(() => {
    if (!isDrawerOpen || !isLoaded || !cartSignature) {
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
              : "Could not verify live stock right now.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [isDrawerOpen, isLoaded, cartSignature, validationAttempt, syncValidation]);

  const isValidationCurrent =
    validationState.signature === cartSignature &&
    validationState.attempt === validationAttempt;
  const isValidating =
    isDrawerOpen && isLoaded && items.length > 0 && !isValidationCurrent;
  const validationMap = isValidationCurrent ? validationState.map : {};
  const validationError = isValidationCurrent ? validationState.error : null;
  const hasSelectedIssues = items.some((item) => {
    if (item.selected === false) return false;
    const entry = validationMap[getCartLineKey(item.productId, item.size)];
    return entry?.available === false;
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isDrawerOpen) {
        closeDrawer();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  useEffect(() => {
    if (isDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isDrawerOpen]);

  if (!isDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end">
      <div
        className="fixed inset-0 bg-ink/40 backdrop-blur-xs transition-opacity duration-300"
        onClick={closeDrawer}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-[100dvh] w-full max-w-md flex-col bg-paper border-l border-border shadow-2xl transition-transform duration-300">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2">
            <span className="type-label text-xs uppercase tracking-widest text-ink font-semibold">
              Shopping Bag
            </span>
            <span className="font-mono text-xs text-ink-soft">
              ({selectedItemCount}/{itemCount} selected)
            </span>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center -mr-2 text-ink-soft hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            aria-label="Close bag"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="bg-canvas px-6 py-2.5 text-center text-[11px] font-mono text-ink-soft border-b border-border">
          {selectedSubtotal >= 30 ? (
            <span className="text-forest font-medium">You qualify for Free Delivery in Phnom Penh</span>
          ) : (
            <span>
              Add <strong className="text-ink font-semibold">${(30 - selectedSubtotal).toFixed(2)}</strong> more for free delivery in Phnom Penh
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-border">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <span className="font-serif text-2xl text-ink-soft/40 italic">Your bag is empty</span>
              <p className="mt-2 text-xs font-mono text-ink-soft">Discover our catalog and select your pieces.</p>
              <button
                type="button"
                onClick={closeDrawer}
                className="mt-6 min-h-[44px] border border-ink px-6 py-2.5 text-xs font-mono uppercase tracking-wider text-ink hover:bg-canvas transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                Continue Browsing
              </button>
            </div>
          ) : (
            items.map((item) => {
              const isSelected = item.selected !== false;
              const lineKey = getCartLineKey(item.productId, item.size);
              const validation = validationMap[lineKey];
              const isUnavailable = Boolean(validation && !validation.available);
              const isUnorderable =
                validation?.reason === "missing" ||
                validation?.reason === "inactive" ||
                validation?.reason === "invalid_size";
              const effectiveMax = validation
                ? validation.availableStock
                : item.maxStock;
              const canIncrease =
                !isUnorderable &&
                (effectiveMax === undefined || item.quantity < effectiveMax);

              return (
                <div
                  key={lineKey}
                  className={`flex items-start gap-3 py-4 transition-opacity ${
                    isUnavailable
                      ? "bg-ctrl-red/5 -mx-2 px-2 opacity-100"
                      : isSelected
                        ? "opacity-100"
                        : "opacity-60"
                  }`}
                >
                  <label
                    className="flex min-h-[44px] min-w-[36px] shrink-0 items-start justify-center pt-2 cursor-pointer"
                    title={isSelected ? "Unselect for checkout" : "Select for checkout"}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectItem(item.productId, item.size)}
                      className="h-4 w-4 rounded-none accent-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                      aria-label={`Select ${item.title}${item.size ? ` size ${item.size}` : ""}`}
                    />
                  </label>

                  <div className="relative h-20 w-20 shrink-0 border border-border bg-backdrop p-2 flex items-center justify-center">
                    <Image
                      src={item.thumbnail}
                      alt={item.title}
                      fill
                      sizes="80px"
                      className="object-contain p-1"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div>
                      <div className="flex justify-between items-start gap-2">
                        <h4 className="text-xs font-medium text-ink line-clamp-1">{item.title}</h4>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId, item.size)}
                          className="flex min-h-[44px] min-w-[44px] -mt-2 -mr-2 items-center justify-center text-ink-soft hover:text-ctrl-red transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                          title="Remove piece"
                          aria-label={`Remove ${item.title}${item.size ? ` size ${item.size}` : ""}`}
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="font-mono text-xs text-ink-soft">
                          ${item.price.toFixed(2)}
                        </span>
                        {item.size && (
                          <span className="text-[10px] font-mono uppercase bg-canvas px-1.5 py-0.5 text-ink border border-border">
                            Size: {item.size}
                          </span>
                        )}
                        {!isSelected && (
                          <span className="text-[9px] font-mono uppercase bg-backdrop px-1 text-ink-soft border border-border">
                            Unselected
                          </span>
                        )}
                      </div>
                      {isUnavailable && validation && (
                        <p
                          role="alert"
                          className="mt-1.5 text-[11px] font-mono text-ctrl-red leading-snug"
                        >
                          {formatRowValidationMessage(item, validation)}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-3">
                      <div className="flex items-center border border-border bg-paper">
                        <button
                          type="button"
                          onClick={() =>
                            updateQty(item.productId, item.quantity - 1, effectiveMax, item.size)
                          }
                          disabled={item.quantity <= 1}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-xs text-ink hover:bg-canvas transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                          aria-label="Decrease quantity"
                        >
                          -
                        </button>
                        <span className="h-11 w-8 flex items-center justify-center text-xs font-mono text-ink border-x border-border">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateQty(item.productId, item.quantity + 1, effectiveMax, item.size)
                          }
                          disabled={!canIncrease}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-xs text-ink hover:bg-canvas transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      <span className="font-mono text-xs font-semibold text-ink">
                        ${(item.price * item.quantity).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-border bg-paper p-6 space-y-4">
            {validationError && (
              <div
                role="alert"
                className="border border-ctrl-red/40 bg-ctrl-red/10 px-3 py-2.5 text-[11px] font-mono text-ink flex items-center justify-between gap-3"
              >
                <span className="text-ctrl-red">{validationError}</span>
                <button
                  type="button"
                  onClick={() => setValidationAttempt((n) => n + 1)}
                  className="shrink-0 min-h-[36px] border border-ctrl-red px-2.5 py-1 text-[11px] font-mono text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="space-y-1.5 font-mono text-xs">
              <div className="flex justify-between text-ink-soft">
                <span>Selected Subtotal</span>
                <div className="text-right">
                  <span className="text-ink font-semibold">${selectedSubtotal.toFixed(2)} USD</span>
                  <span className="text-[10px] text-ink-soft block">≈ {toKhr(selectedSubtotal)}</span>
                </div>
              </div>
              <div className="flex justify-between text-ink-soft text-[11px]">
                <span>Cambodia Delivery</span>
                <span>
                  {isValidating ? "Checking live stock..." : "Calculated at checkout"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <Link
                href="/cart"
                onClick={closeDrawer}
                className="type-label flex min-h-[44px] items-center justify-center border border-ink py-3 text-xs uppercase tracking-widest text-ink hover:bg-canvas transition-colors text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                Review Bag
              </Link>
              {selectedItemCount === 0 ? (
                <Link
                  href="/cart"
                  onClick={closeDrawer}
                  className="type-label flex min-h-[44px] items-center justify-center bg-border py-3 text-xs uppercase tracking-widest text-ink-soft hover:bg-border-strong transition-colors text-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  Select Items
                </Link>
              ) : hasSelectedIssues || Boolean(validationError) ? (
                <Link
                  href="/cart"
                  onClick={closeDrawer}
                  className="type-label flex min-h-[44px] items-center justify-center bg-ctrl-red py-3 text-xs uppercase tracking-widest text-paper hover:bg-terracotta-dark transition-colors text-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  Review Bag Issues
                </Link>
              ) : (
                <Link
                  href="/checkout"
                  onClick={closeDrawer}
                  className="type-label flex min-h-[44px] items-center justify-center bg-ink py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors text-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  Checkout ({selectedItemCount})
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

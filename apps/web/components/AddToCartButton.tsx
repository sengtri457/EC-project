"use client";

import { useState, useRef, useEffect } from "react";
import { Product } from "@/types";
import { useCart } from "@/context/CartContext";
import { getCartLineKey } from "@/lib/cartKey";

interface AddToCartButtonProps {
  product: Product;
}

export default function AddToCartButton({ product }: AddToCartButtonProps) {
  const sizes = product.sizes || [];
  const hasSizes = sizes.length > 0;
  const initialSingleSize = sizes.length === 1 ? sizes[0] : "";

  const [selectedSize, setSelectedSize] = useState<string>(initialSingleSize);
  const [quantity, setQuantity] = useState(1);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const sizeGroupRef = useRef<HTMLDivElement>(null);
  const { addItem, items } = useCart();

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => observer.disconnect();
  }, []);

  const getSizeStock = (sizeLabel: string): number => {
    if (product.sizeStock && sizeLabel in product.sizeStock) {
      const sizeStock = Number(product.sizeStock[sizeLabel] ?? 0);
      return Math.max(0, Math.min(sizeStock, product.stock));
    }
    return product.stock;
  };

  const needsSizeSelection = hasSizes && !selectedSize;
  const sizeMaxStock =
    hasSizes && selectedSize ? getSizeStock(selectedSize) : product.stock;
  const isOutOfStock = product.stock <= 0 || (!needsSizeSelection && sizeMaxStock <= 0);

  const lineKey = getCartLineKey(product.id, selectedSize || undefined);
  const currentInCart =
    items.find((i) => getCartLineKey(i.productId, i.size) === lineKey)?.quantity || 0;
  const remainingStock = Math.max(0, sizeMaxStock - currentInCart);
  const effectiveQty = Math.min(quantity, Math.max(1, remainingStock));
  const canAdd = !needsSizeSelection && !isOutOfStock && remainingStock > 0 && effectiveQty >= 1;

  const handleSelectSize = (sizeLabel: string) => {
    setSelectedSize(sizeLabel);
    setQuantity(1);
  };

  const handleDecrement = () => {
    setQuantity((prev) => Math.max(1, Math.min(prev, remainingStock) - 1));
  };

  const handleIncrement = () => {
    setQuantity((prev) => Math.min(Math.max(1, remainingStock), prev + 1));
  };

  const handleAddToCart = () => {
    if (!canAdd) return;
    addItem(
      {
        productId: product.id,
        title: product.title,
        price: product.price,
        thumbnail: product.thumbnail,
        size: selectedSize || undefined,
        maxStock: sizeMaxStock,
      },
      effectiveQty,
      sizeMaxStock
    );
    setQuantity(1);
  };

  const scrollToSizes = () => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    sizeGroupRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center",
    });
    sizeGroupRef.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus({ preventScroll: true });
  };

  const sendsToSizes = needsSizeSelection && !isOutOfStock;

  const ctaLabel = needsSizeSelection
    ? "Select a Size"
    : isOutOfStock || remainingStock <= 0
      ? "Unavailable"
      : `Add to Bag • $${(product.price * effectiveQty).toFixed(2)}`;

  const stockLabel = needsSizeSelection
    ? product.stock <= 0
      ? "Sold Out in Batch"
      : "Select a size to check availability"
    : isOutOfStock
      ? hasSizes && selectedSize
        ? `Size ${selectedSize} Sold Out`
        : "Sold Out in Batch"
      : remainingStock <= 5
        ? `Limited Inventory: Only ${remainingStock} available${selectedSize ? ` in size ${selectedSize}` : ""}`
        : `In Stock (${remainingStock} available${selectedSize ? ` in size ${selectedSize}` : ""})`;

  return (
    <div ref={containerRef} className="space-y-4">
      {hasSizes && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="uppercase tracking-wider text-ink-soft">
              Size
            </span>
            {selectedSize && (
              <span className="text-ink font-semibold">
                Selected: {selectedSize}
              </span>
            )}
          </div>
          <div
            ref={sizeGroupRef}
            role="radiogroup"
            aria-label="Select size"
            className="flex flex-wrap gap-2"
          >
            {sizes.map((sizeLabel) => {
              const sStock = getSizeStock(sizeLabel);
              const soldOut = sStock <= 0;
              const isSelected = selectedSize === sizeLabel;

              return (
                <button
                  key={sizeLabel}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={soldOut}
                  onClick={() => handleSelectSize(sizeLabel)}
                  className={`min-h-[44px] min-w-[44px] px-3.5 border text-xs font-mono uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red ${
                    soldOut
                      ? "border-border bg-surface text-ink-soft/60 line-through cursor-not-allowed"
                      : isSelected
                        ? "border-ink bg-ink text-paper font-bold cursor-pointer"
                        : "border-border-strong bg-paper text-ink hover:border-ink cursor-pointer"
                  }`}
                >
                  {sizeLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-xs font-mono">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              needsSizeSelection
                ? "bg-border-strong"
                : isOutOfStock
                  ? "bg-ink"
                  : remainingStock <= 5
                    ? "bg-ctrl-red"
                    : "bg-forest"
            }`}
          />
          <span className="text-ink">{stockLabel}</span>
        </div>

        {!needsSizeSelection && currentInCart > 0 && (
          <span className="text-[11px] text-ctrl-red font-bold">
            {currentInCart} in bag
          </span>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex h-12 items-center border border-ink bg-paper">
          <button
            type="button"
            onClick={handleDecrement}
            disabled={!canAdd || effectiveQty <= 1}
            aria-label="Decrease quantity"
            className="flex h-full w-12 items-center justify-center text-ink transition-colors hover:text-ctrl-red disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer font-mono text-base font-bold"
          >
            -
          </button>
          <span className="w-10 text-center font-mono text-sm font-bold text-ink">
            {needsSizeSelection || remainingStock <= 0 ? 0 : effectiveQty}
          </span>
          <button
            type="button"
            onClick={handleIncrement}
            disabled={!canAdd || effectiveQty >= remainingStock}
            aria-label="Increase quantity"
            className="flex h-full w-12 items-center justify-center text-ink transition-colors hover:text-ctrl-red disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer font-mono text-base font-bold"
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={handleAddToCart}
          disabled={!canAdd}
          className="type-label flex h-12 flex-1 items-center justify-center gap-2 bg-ink px-6 text-xs text-paper uppercase tracking-widest shadow-sm transition-all hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red disabled:bg-ink/40 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99]"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
            />
          </svg>
          <span>{ctaLabel}</span>
        </button>
      </div>

      {showStickyBar && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-paper/95 backdrop-blur-md px-4 py-3 shadow-xl sm:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="type-display text-xs text-ink truncate font-semibold">
                {product.title}
              </p>
              <p className="text-xs font-mono font-bold text-terracotta mt-0.5">
                ${product.price.toFixed(2)} USD
                {selectedSize ? ` · Size ${selectedSize}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={sendsToSizes ? scrollToSizes : handleAddToCart}
              disabled={!sendsToSizes && !canAdd}
              className="type-label h-11 px-5 bg-ink text-paper text-xs uppercase tracking-wider font-semibold shadow-sm hover:bg-ink-soft active:scale-95 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer disabled:bg-ink/40 disabled:cursor-not-allowed"
            >
              <span>{ctaLabel}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

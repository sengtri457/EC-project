"use client";

import Image from "next/image";
import type { CartItem, CartValidationItem } from "@/types";
import { useCart } from "@/context/CartContext";
import { formatRowValidationMessage } from "@/lib/cartValidation";

interface CartItemRowProps {
  item: CartItem;
  validation?: CartValidationItem;
  previousPrice?: number;
}

export default function CartItemRow({
  item,
  validation,
  previousPrice,
}: CartItemRowProps) {
  const { updateQty, removeItem, toggleSelectItem } = useCart();
  const maxStock = validation ? validation.availableStock : (item.maxStock ?? 99);
  const isUnavailable = Boolean(validation && !validation.available);
  const isUnorderable =
    validation?.reason === "missing" ||
    validation?.reason === "inactive" ||
    validation?.reason === "invalid_size";
  const canIncrease = !isUnorderable && item.quantity < maxStock;
  const hasPriceChanged =
    previousPrice !== undefined && Math.abs(item.price - previousPrice) > 0.009;

  const isSelected = item.selected !== false;
  const lineTotal = Number((item.price * item.quantity).toFixed(2));

  const rowClasses = isUnavailable
    ? "border-ctrl-red/70 bg-ctrl-red/5"
    : isSelected
      ? "border-border hover:border-border-strong bg-paper"
      : "border-border/60 bg-paper/60 opacity-75";

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5 border shadow-xs transition-all ${rowClasses}`}
    >
      <div className="flex items-start sm:items-center gap-4 min-w-0">
        <label
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center cursor-pointer -ml-2"
          title={isSelected ? "Unselect to checkout later" : "Select to checkout"}
        >
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => toggleSelectItem(item.productId, item.size)}
            aria-label={`Select ${item.title}${item.size ? ` size ${item.size}` : ""} for checkout`}
            className="h-4 w-4 rounded-none accent-ink cursor-pointer transition-transform active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          />
        </label>

        <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-backdrop p-2 border border-border">
          <Image
            src={item.thumbnail}
            alt={item.title}
            fill
            sizes="80px"
            className="object-contain"
          />
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="type-display text-base text-ink line-clamp-1">
              {item.title}
            </span>
            {item.size && (
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 bg-canvas text-ink border border-border">
                Size: {item.size}
              </span>
            )}
            {isUnavailable && (
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 bg-ctrl-red/15 text-ctrl-red border border-ctrl-red/40 font-semibold">
                Action Needed
              </span>
            )}
            {!isSelected && (
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 bg-backdrop text-ink-soft border border-border">
                Saved for later
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-ink-soft font-mono">
            Unit Price:{" "}
            {hasPriceChanged && (
              <span className="line-through text-ink-soft/70 mr-1.5">
                ${previousPrice.toFixed(2)}
              </span>
            )}
            <span className="font-semibold text-ink">
              ${item.price.toFixed(2)}
            </span>
          </p>
          {hasPriceChanged && (
            <p className="mt-0.5 text-[11px] font-mono text-ink">
              Price updated from ${previousPrice.toFixed(2)} to ${item.price.toFixed(2)}.
            </p>
          )}
          <span
            className={`text-[11px] font-mono block mt-0.5 ${
              isUnorderable || maxStock <= 0
                ? "text-ctrl-red font-semibold"
                : "text-ink-soft"
            }`}
          >
            {isUnorderable
              ? "Unavailable"
              : maxStock <= 0
                ? "Out of stock"
                : `Available Stock: ${maxStock} ${maxStock === 1 ? "unit" : "units"}`}
          </span>

          {isUnavailable && validation && (
            <div role="alert" className="mt-2 space-y-1.5">
              <p className="text-[11px] font-mono text-ctrl-red font-medium">
                {formatRowValidationMessage(item, validation)}
              </p>
              {validation.reason === "insufficient_stock" &&
                validation.availableStock > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateQty(
                        item.productId,
                        validation.availableStock,
                        validation.availableStock,
                        item.size
                      )
                    }
                    className="min-h-[36px] border border-ctrl-red px-2.5 py-1 text-[11px] font-mono text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                  >
                    Set qty to {validation.availableStock}
                  </button>
                )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-5 border-t border-border pt-3 sm:border-0 sm:pt-0 shrink-0">
        <div className="flex h-11 items-center border border-ink bg-paper">
          <button
            type="button"
            onClick={() =>
              updateQty(item.productId, item.quantity - 1, maxStock, item.size)
            }
            disabled={item.quantity <= 1}
            aria-label="Decrease quantity"
            className="flex min-h-[44px] min-w-[44px] h-full w-11 items-center justify-center text-ink hover:text-ctrl-red disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-mono cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          >
            -
          </button>
          <span className="w-8 text-center text-xs font-mono font-bold text-ink">
            {item.quantity}
          </span>
          <button
            type="button"
            onClick={() =>
              updateQty(item.productId, item.quantity + 1, maxStock, item.size)
            }
            disabled={!canIncrease}
            aria-label="Increase quantity"
            className="flex min-h-[44px] min-w-[44px] h-full w-11 items-center justify-center text-ink hover:text-ctrl-red disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-mono cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          >
            +
          </button>
        </div>

        <div className="text-right min-w-20">
          <span
            className={`font-mono text-sm font-bold block ${
              isSelected ? "text-ink" : "text-ink-soft"
            }`}
          >
            ${lineTotal.toFixed(2)}
          </span>
          <button
            type="button"
            onClick={() => removeItem(item.productId, item.size)}
            className="inline-flex min-h-[44px] items-center justify-end text-[11px] font-mono text-ink-soft hover:text-ctrl-red transition-colors underline cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}

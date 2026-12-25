"use client";

import type { MouseEvent } from "react";
import type { Product } from "@/types";
import { useCart } from "@/context/CartContext";

interface QuickAddButtonProps {
  product: Product;
  compact?: boolean;
  className?: string;
}

export default function QuickAddButton({
  product,
  compact = false,
  className = "",
}: QuickAddButtonProps) {
  const { addItem, items } = useCart();

  const isOutOfStock = product.stock <= 0;
  const inCart =
    items.find((item) => item.productId === product.id)?.quantity || 0;
  const remaining = Math.max(0, product.stock - inCart);
  const disabled = isOutOfStock || remaining <= 0;

  const label = isOutOfStock
    ? "Out of Stock"
    : remaining <= 0
      ? "Max in Bag"
      : "Add to Cart";

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    addItem(
      {
        productId: product.id,
        title: product.title,
        price: product.price,
        thumbnail: product.thumbnail,
        maxStock: product.stock,
      },
      1,
      product.stock
    );
  };

  const sizeClasses = compact
    ? "px-2.5 py-1.5 text-[10px]"
    : "px-4 py-2 text-[11px]";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      className={`border border-ink bg-ink text-paper font-mono uppercase tracking-wider transition-colors hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red disabled:border-border disabled:bg-ink/40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${sizeClasses} ${className}`}
    >
      {label}
    </button>
  );
}

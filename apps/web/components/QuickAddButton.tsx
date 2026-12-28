"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import type { Product } from "@/types";
import { useCart } from "@/context/CartContext";
import { getCartLineKey } from "@/lib/cartKey";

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

  const sizes = product.sizes || [];
  const hasMultipleSizes = sizes.length > 1;
  const singleSize = sizes.length === 1 ? sizes[0] : undefined;
  const singleMaxStock = singleSize
    ? (product.sizeStock?.[singleSize] ?? product.stock)
    : product.stock;

  const isOutOfStock = product.stock <= 0 || (!hasMultipleSizes && singleMaxStock <= 0);
  const sizeClasses = compact
    ? "px-2.5 py-1.5 text-[10px]"
    : "px-4 py-2 text-[11px]";

  if (!isOutOfStock && hasMultipleSizes) {
    return (
      <Link
        href={`/products/${product.id}`}
        onClick={(event) => event.stopPropagation()}
        className={`inline-flex items-center justify-center border border-ink bg-paper text-ink font-mono uppercase tracking-wider transition-colors hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red whitespace-nowrap ${sizeClasses} ${className}`}
      >
        Select Size
      </Link>
    );
  }

  const lineKey = getCartLineKey(product.id, singleSize);
  const inCart =
    items.find((item) => getCartLineKey(item.productId, item.size) === lineKey)
      ?.quantity || 0;
  const remaining = Math.max(0, singleMaxStock - inCart);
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
        size: singleSize,
        maxStock: singleMaxStock,
      },
      1,
      singleMaxStock
    );
  };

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

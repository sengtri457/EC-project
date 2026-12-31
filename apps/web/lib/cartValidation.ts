import type { CartItem, CartValidationItem } from "@/types";
import { getCartLineKey } from "./cartKey";

export type PriceChangeRecord = {
  previousPrice: number;
  livePrice: number;
};

export function getCartValidationSignature(items: CartItem[]): string {
  return items
    .map(
      (item) =>
        `${getCartLineKey(item.productId, item.size)}:${item.quantity}`
    )
    .join("|");
}

function preferValidationEntry(
  existing: CartValidationItem | undefined,
  candidate: CartValidationItem
): CartValidationItem {
  if (!existing) return candidate;
  if (existing.available && !candidate.available) return candidate;
  if (!existing.available && candidate.available) return existing;
  return candidate.availableStock < existing.availableStock
    ? candidate
    : existing;
}

export function buildValidationMap(
  results: CartValidationItem[]
): Record<string, CartValidationItem> {
  const map: Record<string, CartValidationItem> = {};
  for (const entry of results) {
    if (entry.productId === null) continue;
    const key = getCartLineKey(entry.productId, entry.size ?? undefined);
    map[key] = preferValidationEntry(map[key], entry);
  }
  return map;
}

export function detectPriceChanges(
  items: CartItem[],
  validationMap: Record<string, CartValidationItem>,
  existing: Record<string, PriceChangeRecord> = {}
): Record<string, PriceChangeRecord> {
  const next: Record<string, PriceChangeRecord> = {};

  for (const item of items) {
    const key = getCartLineKey(item.productId, item.size);
    const result = validationMap[key];
    const prior = existing[key];

    if (
      result &&
      result.livePrice !== null &&
      Number.isFinite(result.livePrice) &&
      result.livePrice >= 0
    ) {
      const livePrice = result.livePrice;
      if (Math.abs(livePrice - item.price) > 0.009) {
        next[key] = {
          previousPrice: prior?.previousPrice ?? item.price,
          livePrice,
        };
        continue;
      }
      if (
        prior &&
        Math.abs(prior.livePrice - livePrice) <= 0.009 &&
        Math.abs(prior.previousPrice - livePrice) > 0.009
      ) {
        next[key] = prior;
        continue;
      }
      continue;
    }

    if (prior) {
      next[key] = prior;
    }
  }

  return next;
}

export function formatCartValidationIssue(
  item: CartItem,
  result: CartValidationItem
): string {
  const label = item.size ? `${item.title} (Size ${item.size})` : item.title;
  if (result.reason === "insufficient_stock") {
    if (result.availableStock <= 0) {
      return `${label}: currently out of stock. Remove this item to continue.`;
    }
    return `${label}: only ${result.availableStock} left in stock (you selected ${item.quantity}).`;
  }
  if (result.reason === "invalid_size") {
    return `${label}: selected size is no longer available. Remove and choose another size.`;
  }
  if (result.reason === "invalid_quantity") {
    return `${label}: invalid quantity. Adjust quantity or remove this item.`;
  }
  return `${label}: no longer available for purchase. Remove it from your bag.`;
}

export function formatRowValidationMessage(
  item: CartItem,
  result: CartValidationItem
): string {
  if (result.reason === "insufficient_stock") {
    if (result.availableStock <= 0) {
      return "Currently out of stock. Remove this item to continue.";
    }
    return `Only ${result.availableStock} left in stock (you selected ${item.quantity}).`;
  }
  if (result.reason === "invalid_size") {
    return "Selected size is no longer available. Remove and choose another size.";
  }
  if (result.reason === "invalid_quantity") {
    return "Invalid quantity. Adjust quantity or remove this item.";
  }
  return "No longer available for purchase. Remove it from your bag.";
}

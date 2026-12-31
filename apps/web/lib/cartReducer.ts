import type { CartItem, CartValidationItem } from "@/types";
import { getCartLineKey } from "./cartKey";

export type CartState = {
  items: CartItem[];
  isLoaded: boolean;
};

export type CartAction =
  | { type: "LOAD"; payload: unknown }
  | {
      type: "ADD";
      payload: {
        item: Omit<CartItem, "quantity">;
        quantity: number;
        maxStock?: number;
      };
    }
  | {
      type: "UPDATE_QTY";
      payload: {
        productId: number;
        size?: string;
        quantity: number;
        maxStock?: number;
      };
    }
  | { type: "REMOVE"; payload: { productId: number; size?: string } }
  | { type: "TOGGLE_SELECT"; payload: { productId: number; size?: string } }
  | {
      type: "SET_SELECT";
      payload: { productId: number; size?: string; selected: boolean };
    }
  | { type: "TOGGLE_SELECT_ALL"; payload: { selected?: boolean } }
  | { type: "SYNC_VALIDATION"; payload: CartValidationItem[] }
  | { type: "REMOVE_SELECTED" }
  | { type: "CLEAR" };

function matchesLine(item: CartItem, productId: number, size?: string): boolean {
  return (
    getCartLineKey(item.productId, item.size) ===
    getCartLineKey(productId, size)
  );
}

function sanitizeLoadedItems(payload: unknown): CartItem[] {
  if (!Array.isArray(payload)) {
    return [];
  }

  const deduped = new Map<string, CartItem>();
  for (const entry of payload) {
    if (typeof entry !== "object" || entry === null) continue;
    const raw = entry as Record<string, unknown>;

    const productId = raw.productId;
    if (
      typeof productId !== "number" ||
      !Number.isInteger(productId) ||
      productId <= 0
    ) {
      continue;
    }

    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title) continue;

    const price = raw.price;
    if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
      continue;
    }

    const quantity = raw.quantity;
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      continue;
    }

    const thumbnail = typeof raw.thumbnail === "string" ? raw.thumbnail : "";
    const size =
      typeof raw.size === "string" && raw.size.trim().length > 0
        ? raw.size.trim()
        : undefined;
    const maxStock =
      typeof raw.maxStock === "number" &&
      Number.isFinite(raw.maxStock) &&
      raw.maxStock >= 0
        ? Math.floor(raw.maxStock)
        : undefined;
    const selected = raw.selected === false ? false : true;

    const key = getCartLineKey(productId, size);
    const existing = deduped.get(key);
    if (existing) {
      const mergedMax =
        maxStock !== undefined && existing.maxStock !== undefined
          ? Math.min(existing.maxStock, maxStock)
          : (maxStock ?? existing.maxStock);
      let mergedQty = existing.quantity + quantity;
      if (mergedMax !== undefined && mergedMax > 0 && mergedQty > mergedMax) {
        mergedQty = mergedMax;
      }
      deduped.set(key, {
        ...existing,
        price,
        quantity: mergedQty,
        maxStock: mergedMax,
        selected: existing.selected !== false || selected,
      });
      continue;
    }

    deduped.set(key, {
      productId,
      title,
      price,
      thumbnail,
      size,
      quantity,
      maxStock,
      selected,
    });
  }

  return Array.from(deduped.values());
}

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "LOAD":
      return {
        ...state,
        items: sanitizeLoadedItems(action.payload),
        isLoaded: true,
      };

    case "ADD": {
      const { item, quantity, maxStock } = action.payload;
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return state;
      }
      const addQty = Math.floor(quantity);
      if (addQty <= 0) {
        return state;
      }

      const effectiveMax = maxStock ?? item.maxStock;
      if (effectiveMax !== undefined && effectiveMax <= 0) {
        return state;
      }

      const existingIndex = state.items.findIndex((entry) =>
        matchesLine(entry, item.productId, item.size)
      );

      if (existingIndex > -1) {
        const existing = state.items[existingIndex];
        const cap = effectiveMax ?? existing.maxStock;
        if (cap !== undefined && cap <= 0) {
          return state;
        }
        let newQty = existing.quantity + addQty;
        if (cap !== undefined && newQty > cap) {
          newQty = cap;
        }

        const nextItems = [...state.items];
        nextItems[existingIndex] = {
          ...existing,
          price: item.price,
          title: item.title,
          thumbnail: item.thumbnail,
          size: item.size ?? existing.size,
          maxStock: cap,
          quantity: newQty,
          selected: true,
        };
        return { ...state, items: nextItems };
      }

      let initialQty = addQty;
      if (effectiveMax !== undefined && initialQty > effectiveMax) {
        initialQty = effectiveMax;
      }
      if (initialQty <= 0) {
        return state;
      }

      return {
        ...state,
        items: [
          ...state.items,
          {
            productId: item.productId,
            title: item.title,
            price: item.price,
            thumbnail: item.thumbnail,
            size: item.size,
            quantity: initialQty,
            selected: true,
            maxStock: effectiveMax,
          },
        ],
      };
    }

    case "UPDATE_QTY": {
      const { productId, size, quantity, maxStock } = action.payload;
      if (quantity <= 0) {
        return {
          ...state,
          items: state.items.filter((i) => !matchesLine(i, productId, size)),
        };
      }

      const nextQty = Math.floor(quantity);
      return {
        ...state,
        items: state.items.map((item) => {
          if (!matchesLine(item, productId, size)) return item;
          const cap = maxStock ?? item.maxStock;
          const validQty =
            cap !== undefined && cap > 0 && nextQty > cap ? cap : nextQty;
          return { ...item, quantity: validQty, maxStock: cap };
        }),
      };
    }

    case "SYNC_VALIDATION": {
      if (action.payload.length === 0 || state.items.length === 0) {
        return state;
      }

      const byKey = new Map<string, CartValidationItem>();
      for (const entry of action.payload) {
        if (entry.productId === null) continue;
        const key = getCartLineKey(entry.productId, entry.size ?? undefined);
        const existing = byKey.get(key);
        if (
          !existing ||
          (existing.available && !entry.available) ||
          (existing.available === entry.available &&
            entry.availableStock < existing.availableStock)
        ) {
          byKey.set(key, entry);
        }
      }

      let changed = false;
      const nextItems = state.items.map((item) => {
        const validation = byKey.get(getCartLineKey(item.productId, item.size));
        if (!validation) return item;

        const nextPrice =
          validation.livePrice !== null &&
          Number.isFinite(validation.livePrice) &&
          validation.livePrice >= 0
            ? validation.livePrice
            : item.price;
        const nextMaxStock =
          typeof validation.availableStock === "number" &&
          Number.isFinite(validation.availableStock) &&
          validation.availableStock >= 0
            ? Math.floor(validation.availableStock)
            : item.maxStock;
        const nextTitle =
          validation.title && validation.title.trim().length > 0
            ? validation.title.trim()
            : item.title;
        const nextSize =
          validation.size &&
          validation.size.trim().length > 0 &&
          validation.reason !== "invalid_size"
            ? validation.size.trim()
            : item.size;

        if (
          nextPrice === item.price &&
          nextMaxStock === item.maxStock &&
          nextTitle === item.title &&
          nextSize === item.size
        ) {
          return item;
        }

        changed = true;
        return {
          ...item,
          price: nextPrice,
          maxStock: nextMaxStock,
          title: nextTitle,
          size: nextSize,
        };
      });

      return changed ? { ...state, items: nextItems } : state;
    }

    case "REMOVE":
      return {
        ...state,
        items: state.items.filter(
          (i) => !matchesLine(i, action.payload.productId, action.payload.size)
        ),
      };

    case "TOGGLE_SELECT":
      return {
        ...state,
        items: state.items.map((item) =>
          matchesLine(item, action.payload.productId, action.payload.size)
            ? { ...item, selected: item.selected === false ? true : false }
            : item
        ),
      };

    case "SET_SELECT":
      return {
        ...state,
        items: state.items.map((item) =>
          matchesLine(item, action.payload.productId, action.payload.size)
            ? { ...item, selected: action.payload.selected }
            : item
        ),
      };

    case "TOGGLE_SELECT_ALL": {
      const areAllSelected =
        state.items.length > 0 && state.items.every((i) => i.selected !== false);
      const targetState =
        action.payload.selected !== undefined
          ? action.payload.selected
          : !areAllSelected;
      return {
        ...state,
        items: state.items.map((item) => ({
          ...item,
          selected: targetState,
        })),
      };
    }

    case "REMOVE_SELECTED":
      return {
        ...state,
        items: state.items.filter((item) => item.selected === false),
      };

    case "CLEAR":
      return {
        ...state,
        items: [],
      };

    default:
      return state;
  }
}

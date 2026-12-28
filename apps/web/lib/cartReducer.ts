import type { CartItem } from "@/types";
import { getCartLineKey } from "./cartKey";

export type CartState = {
  items: CartItem[];
  isLoaded: boolean;
};

export type CartAction =
  | { type: "LOAD"; payload: CartItem[] }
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
  | { type: "REMOVE_SELECTED" }
  | { type: "CLEAR" };

function matchesLine(item: CartItem, productId: number, size?: string): boolean {
  return (
    getCartLineKey(item.productId, item.size) ===
    getCartLineKey(productId, size)
  );
}

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "LOAD":
      return {
        ...state,
        items: action.payload.map((item) => ({
          ...item,
          selected: item.selected ?? true,
        })),
        isLoaded: true,
      };

    case "ADD": {
      const { item, quantity, maxStock } = action.payload;
      const effectiveMax = maxStock ?? item.maxStock;
      const existingIndex = state.items.findIndex((entry) =>
        matchesLine(entry, item.productId, item.size)
      );

      if (existingIndex > -1) {
        const existing = state.items[existingIndex];
        const cap = effectiveMax ?? existing.maxStock;
        let newQty = existing.quantity + quantity;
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

      let initialQty = quantity;
      if (effectiveMax !== undefined && initialQty > effectiveMax) {
        initialQty = effectiveMax;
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

      return {
        ...state,
        items: state.items.map((item) => {
          if (!matchesLine(item, productId, size)) return item;
          const cap = maxStock ?? item.maxStock;
          const validQty = cap !== undefined && quantity > cap ? cap : quantity;
          return { ...item, quantity: validQty, maxStock: cap };
        }),
      };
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

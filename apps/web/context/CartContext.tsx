"use client";

import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useRef,
  useState,
  useCallback,
  ReactNode,
} from "react";
import type { CartItem, CartValidationItem } from "@/types";
import { cartReducer } from "@/lib/cartReducer";
import { getStorageItem, setStorageItem } from "@/lib/storage";

const CART_STORAGE_KEY = "cart";

interface CartContextType {
  items: CartItem[];
  isLoaded: boolean;
  addItem: (
    item: Omit<CartItem, "quantity">,
    quantity?: number,
    maxStock?: number,
    showDrawer?: boolean
  ) => void;
  removeItem: (productId: number, size?: string) => void;
  updateQty: (
    productId: number,
    quantity: number,
    maxStock?: number,
    size?: string
  ) => void;
  clearCart: () => void;
  toggleSelectItem: (productId: number, size?: string) => void;
  setItemSelected: (productId: number, selected: boolean, size?: string) => void;
  toggleSelectAll: (selected?: boolean) => void;
  removeSelectedItems: () => void;
  syncValidation: (results: CartValidationItem[]) => void;
  selectedItems: CartItem[];
  selectedItemCount: number;
  selectedSubtotal: number;
  selectedTax: number;
  selectedTotal: number;
  isAllSelected: boolean;
  hasSelectedItems: boolean;
  itemCount: number;
  subtotal: number;
  tax: number;
  total: number;
  toastMessage: string | null;
  dismissToast: () => void;
  isDrawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, {
    items: [],
    isLoaded: false,
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialLoadRef = useRef(false);

  useEffect(() => {
    const savedCart = getStorageItem<CartItem[]>(CART_STORAGE_KEY, []);
    dispatch({ type: "LOAD", payload: savedCart });
    initialLoadRef.current = true;
  }, []);

  useEffect(() => {
    if (!initialLoadRef.current || !state.isLoaded) return;
    setStorageItem(CART_STORAGE_KEY, state.items);
  }, [state.items, state.isLoaded]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastMessage(null);
  }, []);

  const openDrawer = useCallback(() => {
    setIsDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setIsDrawerOpen(false);
  }, []);

  const addItem = useCallback(
    (
      item: Omit<CartItem, "quantity">,
      quantity = 1,
      maxStock?: number,
      showDrawer = true
    ) => {
      const effectiveMax = maxStock ?? item.maxStock;
      if (
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        (effectiveMax !== undefined && effectiveMax <= 0)
      ) {
        return;
      }
      dispatch({
        type: "ADD",
        payload: { item, quantity, maxStock },
      });
      const sizeLabel = item.size ? ` (Size ${item.size})` : "";
      showToast(`Added "${item.title}"${sizeLabel} to your bag.`);
      if (showDrawer) {
        setIsDrawerOpen(true);
      }
    },
    [showToast]
  );

  const removeItem = useCallback((productId: number, size?: string) => {
    dispatch({ type: "REMOVE", payload: { productId, size } });
  }, []);

  const updateQty = useCallback(
    (productId: number, quantity: number, maxStock?: number, size?: string) => {
      dispatch({
        type: "UPDATE_QTY",
        payload: { productId, quantity, maxStock, size },
      });
    },
    []
  );

  const clearCart = useCallback(() => {
    dispatch({ type: "CLEAR" });
  }, []);

  const toggleSelectItem = useCallback((productId: number, size?: string) => {
    dispatch({ type: "TOGGLE_SELECT", payload: { productId, size } });
  }, []);

  const setItemSelected = useCallback(
    (productId: number, selected: boolean, size?: string) => {
      dispatch({ type: "SET_SELECT", payload: { productId, selected, size } });
    },
    []
  );

  const toggleSelectAll = useCallback((selected?: boolean) => {
    dispatch({ type: "TOGGLE_SELECT_ALL", payload: { selected } });
  }, []);

  const removeSelectedItems = useCallback(() => {
    dispatch({ type: "REMOVE_SELECTED" });
  }, []);

  const syncValidation = useCallback((results: CartValidationItem[]) => {
    dispatch({ type: "SYNC_VALIDATION", payload: results });
  }, []);

  const itemCount = state.items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = Number(
    state.items.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2)
  );
  const tax = 0;
  const total = subtotal;

  const selectedItems = state.items.filter((item) => item.selected !== false);
  const selectedItemCount = selectedItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );
  const selectedSubtotal = Number(
    selectedItems
      .reduce((sum, item) => sum + item.price * item.quantity, 0)
      .toFixed(2)
  );
  const selectedTax = 0;
  const selectedTotal = selectedSubtotal;
  const isAllSelected =
    state.items.length > 0 && state.items.every((item) => item.selected !== false);
  const hasSelectedItems = selectedItems.length > 0;

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        isLoaded: state.isLoaded,
        addItem,
        removeItem,
        updateQty,
        clearCart,
        toggleSelectItem,
        setItemSelected,
        toggleSelectAll,
        removeSelectedItems,
        syncValidation,
        selectedItems,
        selectedItemCount,
        selectedSubtotal,
        selectedTax,
        selectedTotal,
        isAllSelected,
        hasSelectedItems,
        itemCount,
        subtotal,
        tax,
        total,
        toastMessage,
        dismissToast,
        isDrawerOpen,
        openDrawer,
        closeDrawer,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}

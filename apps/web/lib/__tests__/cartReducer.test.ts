import { describe, expect, it } from "vitest";
import { cartReducer } from "../cartReducer";

describe("cartReducer", () => {
  it("stores identical products in different sizes as separate lines", () => {
    let state = cartReducer({ items: [], isLoaded: true }, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Raw Denim Jacket", price: 220, thumbnail: "/a.webp", size: "M" },
        quantity: 1,
        maxStock: 5,
      },
    });
    state = cartReducer(state, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Raw Denim Jacket", price: 220, thumbnail: "/a.webp", size: "L" },
        quantity: 2,
        maxStock: 3,
      },
    });

    expect(state.items).toHaveLength(2);
    expect(state.items[0]).toMatchObject({ productId: 1, size: "M", quantity: 1, maxStock: 5 });
    expect(state.items[1]).toMatchObject({ productId: 1, size: "L", quantity: 2, maxStock: 3 });
  });

  it("increments and caps only the matching product and size line", () => {
    let state = cartReducer({ items: [], isLoaded: true }, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Raw Denim Jacket", price: 220, thumbnail: "/a.webp", size: "M" },
        quantity: 2,
        maxStock: 3,
      },
    });
    state = cartReducer(state, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Raw Denim Jacket", price: 220, thumbnail: "/a.webp", size: "L" },
        quantity: 1,
        maxStock: 4,
      },
    });
    state = cartReducer(state, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Raw Denim Jacket", price: 220, thumbnail: "/a.webp", size: "M" },
        quantity: 5,
        maxStock: 3,
      },
    });

    expect(state.items[0].quantity).toBe(3);
    expect(state.items[1].quantity).toBe(1);
  });

  it("updates, toggles selection, and removes only the targeted size line", () => {
    const initial = {
      isLoaded: true,
      items: [
        { productId: 1, title: "Jacket", price: 220, thumbnail: "/a.webp", size: "M", quantity: 1, maxStock: 5, selected: true },
        { productId: 1, title: "Jacket", price: 220, thumbnail: "/a.webp", size: "L", quantity: 2, maxStock: 5, selected: true },
      ],
    };

    const updated = cartReducer(initial, {
      type: "UPDATE_QTY",
      payload: { productId: 1, size: "M", quantity: 4 },
    });
    expect(updated.items[0].quantity).toBe(4);
    expect(updated.items[1].quantity).toBe(2);

    const toggled = cartReducer(updated, {
      type: "TOGGLE_SELECT",
      payload: { productId: 1, size: "M" },
    });
    expect(toggled.items[0].selected).toBe(false);
    expect(toggled.items[1].selected).toBe(true);

    const removed = cartReducer(toggled, {
      type: "REMOVE",
      payload: { productId: 1, size: "M" },
    });
    expect(removed.items).toHaveLength(1);
    expect(removed.items[0].size).toBe("L");
  });

  it("loads legacy localStorage entries without size safely", () => {
    const state = cartReducer(
      { items: [], isLoaded: false },
      {
        type: "LOAD",
        payload: [
          { productId: 9, title: "Canvas Tote", price: 25, thumbnail: "/t.webp", quantity: 1 },
        ],
      }
    );
    expect(state.isLoaded).toBe(true);
    expect(state.items[0]).toMatchObject({ productId: 9, quantity: 1, selected: true });
  });

  it("sanitizes corrupted LOAD payloads and merges case-variant duplicate lines", () => {
    expect(
      cartReducer({ items: [], isLoaded: false }, { type: "LOAD", payload: "bad-data" })
    ).toEqual({ items: [], isLoaded: true });

    expect(
      cartReducer({ items: [], isLoaded: false }, { type: "LOAD", payload: { items: [] } })
    ).toEqual({ items: [], isLoaded: true });

    const state = cartReducer(
      { items: [], isLoaded: false },
      {
        type: "LOAD",
        payload: [
          null,
          { productId: "1", title: "Bad ID", price: 10, thumbnail: "/a.webp", quantity: 1 },
          { productId: 2, title: "   ", price: 10, thumbnail: "/a.webp", quantity: 1 },
          { productId: 3, title: "Neg Price", price: -5, thumbnail: "/a.webp", quantity: 1 },
          { productId: 4, title: "Zero Qty", price: 10, thumbnail: "/a.webp", quantity: 0 },
          { productId: 5, title: "Denim Shirt", price: 40, thumbnail: "/d.webp", size: "m", quantity: 1, maxStock: 3 },
          { productId: 5, title: "Denim Shirt", price: 42, thumbnail: "/d.webp", size: "M", quantity: 4, maxStock: 3 },
        ],
      }
    );

    expect(state.isLoaded).toBe(true);
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({
      productId: 5,
      size: "m",
      price: 42,
      quantity: 3,
      maxStock: 3,
      selected: true,
    });
  });

  it("refuses to add items when maxStock or quantity is zero or negative", () => {
    const empty = { items: [], isLoaded: true };
    const zeroStock = cartReducer(empty, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Jacket", price: 120, thumbnail: "/a.webp", size: "M" },
        quantity: 1,
        maxStock: 0,
      },
    });
    expect(zeroStock.items).toHaveLength(0);

    const zeroQty = cartReducer(empty, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Jacket", price: 120, thumbnail: "/a.webp", size: "M" },
        quantity: 0,
        maxStock: 5,
      },
    });
    expect(zeroQty.items).toHaveLength(0);

    const existing = cartReducer(empty, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Jacket", price: 120, thumbnail: "/a.webp", size: "M" },
        quantity: 2,
        maxStock: 5,
      },
    });
    const afterOutOfStockAdd = cartReducer(existing, {
      type: "ADD",
      payload: {
        item: { productId: 1, title: "Jacket", price: 120, thumbnail: "/a.webp", size: "M" },
        quantity: 1,
        maxStock: 0,
      },
    });
    expect(afterOutOfStockAdd).toBe(existing);
    expect(afterOutOfStockAdd.items[0].quantity).toBe(2);
  });

  it("does not clamp UPDATE_QTY down to zero when maxStock is zero", () => {
    const initial = {
      isLoaded: true,
      items: [
        { productId: 1, title: "Jacket", price: 120, thumbnail: "/a.webp", size: "M", quantity: 2, maxStock: 0, selected: true },
      ],
    };
    const updated = cartReducer(initial, {
      type: "UPDATE_QTY",
      payload: { productId: 1, size: "M", quantity: 1, maxStock: 0 },
    });
    expect(updated.items[0].quantity).toBe(1);
    expect(updated.items[0].maxStock).toBe(0);
  });

  it("syncs live validation prices, stock, title, and canonical size casing without changing quantity", () => {
    const initial = {
      isLoaded: true,
      items: [
        { productId: 3, title: "Old Title", price: 95, thumbnail: "/a.webp", size: "m", quantity: 5, maxStock: 10, selected: true },
      ],
    };

    const synced = cartReducer(initial, {
      type: "SYNC_VALIDATION",
      payload: [
        {
          productId: 3,
          size: "M",
          available: false,
          reason: "insufficient_stock",
          livePrice: 110,
          availableStock: 2,
          title: "Thermal Long Sleeve",
        },
      ],
    });

    expect(synced.items[0]).toMatchObject({
      productId: 3,
      title: "Thermal Long Sleeve",
      price: 110,
      size: "M",
      quantity: 5,
      maxStock: 2,
    });

    const unchanged = cartReducer(synced, {
      type: "SYNC_VALIDATION",
      payload: [
        {
          productId: 3,
          size: "M",
          available: false,
          reason: "insufficient_stock",
          livePrice: 110,
          availableStock: 2,
          title: "Thermal Long Sleeve",
        },
      ],
    });
    expect(unchanged).toBe(synced);
  });
});

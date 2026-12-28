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
});

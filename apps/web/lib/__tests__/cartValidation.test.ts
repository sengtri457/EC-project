import { describe, expect, it } from "vitest";
import type { CartItem, CartValidationItem } from "@/types";
import {
  buildValidationMap,
  detectPriceChanges,
  formatCartValidationIssue,
  formatRowValidationMessage,
  getCartValidationSignature,
} from "../cartValidation";

const sampleItem: CartItem = {
  productId: 3,
  title: "Thermal Long Sleeve",
  price: 95,
  thumbnail: "/thermal.webp",
  size: "m",
  quantity: 4,
  maxStock: 10,
  selected: true,
};

describe("cartValidation helpers", () => {
  it("builds a stable signature independent of price and maxStock", () => {
    const sigA = getCartValidationSignature([sampleItem]);
    const sigB = getCartValidationSignature([
      { ...sampleItem, price: 120, maxStock: 2, size: "M" },
    ]);
    expect(sigA).toBe("3::M:4");
    expect(sigB).toBe(sigA);
  });

  it("normalizes size casing in buildValidationMap and prefers unavailable on collision", () => {
    const results: CartValidationItem[] = [
      {
        productId: 3,
        size: "m",
        available: true,
        reason: null,
        livePrice: 95,
        availableStock: 5,
        title: "Thermal Long Sleeve",
      },
      {
        productId: 3,
        size: "M",
        available: false,
        reason: "insufficient_stock",
        livePrice: 95,
        availableStock: 2,
        title: "Thermal Long Sleeve",
      },
      {
        productId: null,
        size: null,
        available: false,
        reason: "missing",
        livePrice: null,
        availableStock: 0,
        title: null,
      },
    ];

    const map = buildValidationMap(results);
    expect(Object.keys(map)).toEqual(["3::M"]);
    expect(map["3::M"].available).toBe(false);
    expect(map["3::M"].availableStock).toBe(2);
  });

  it("detects price changes and preserves notices after item price syncs", () => {
    const map = buildValidationMap([
      {
        productId: 3,
        size: "M",
        available: true,
        reason: null,
        livePrice: 110,
        availableStock: 10,
        title: "Thermal Long Sleeve",
      },
    ]);

    const detected = detectPriceChanges([sampleItem], map);
    expect(detected["3::M"]).toEqual({ previousPrice: 95, livePrice: 110 });

    const syncedItem = { ...sampleItem, price: 110, size: "M" };
    const preserved = detectPriceChanges([syncedItem], map, detected);
    expect(preserved["3::M"]).toEqual({ previousPrice: 95, livePrice: 110 });

    const revertedMap = buildValidationMap([
      {
        productId: 3,
        size: "M",
        available: true,
        reason: null,
        livePrice: 95,
        availableStock: 10,
        title: "Thermal Long Sleeve",
      },
    ]);
    const cleared = detectPriceChanges(
      [{ ...sampleItem, price: 95, size: "M" }],
      revertedMap,
      preserved
    );
    expect(cleared["3::M"]).toBeUndefined();
  });

  it("formats clear actionable messages for summary and row feedback", () => {
    const limited: CartValidationItem = {
      productId: 3,
      size: "M",
      available: false,
      reason: "insufficient_stock",
      livePrice: 95,
      availableStock: 2,
      title: "Thermal Long Sleeve",
    };
    expect(formatCartValidationIssue(sampleItem, limited)).toContain(
      "only 2 left in stock (you selected 4)"
    );
    expect(formatRowValidationMessage(sampleItem, limited)).toContain(
      "Only 2 left in stock"
    );

    const outOfStock: CartValidationItem = {
      ...limited,
      availableStock: 0,
    };
    expect(formatCartValidationIssue(sampleItem, outOfStock)).toContain(
      "currently out of stock"
    );

    const badSize: CartValidationItem = {
      ...limited,
      reason: "invalid_size",
      availableStock: 0,
    };
    expect(formatRowValidationMessage(sampleItem, badSize)).toContain(
      "Selected size is no longer available"
    );

    const inactive: CartValidationItem = {
      ...limited,
      reason: "inactive",
      availableStock: 0,
    };
    expect(formatCartValidationIssue(sampleItem, inactive)).toContain(
      "no longer available for purchase"
    );
  });
});

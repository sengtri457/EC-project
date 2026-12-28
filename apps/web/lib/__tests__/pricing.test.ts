import { describe, expect, it } from "vitest";
import { calculateOrderTotals, calculateShipping } from "../pricing";

describe("pricing parity with Flask backend", () => {
  it("matches Phnom Penh express, standard, and provincial tiers", () => {
    expect(calculateShipping(29.99, "phnom_penh_express", "Phnom Penh")).toBe(
      1.5
    );
    expect(calculateShipping(30.0, "phnom_penh_express", "Phnom Penh")).toBe(0);
    expect(calculateShipping(29.99, "phnom_penh_standard", "Phnom Penh")).toBe(
      1.0
    );
    expect(calculateShipping(30.0, "phnom_penh_standard", "Phnom Penh")).toBe(
      0
    );
    expect(calculateShipping(120, "provincial", "Phnom Penh")).toBe(2.5);
    expect(calculateShipping(120, "phnom_penh_express", "Siem Reap")).toBe(2.5);
  });

  it("computes tax-included USD and KHR totals", () => {
    expect(
      calculateOrderTotals(25, "phnom_penh_standard", "Phnom Penh")
    ).toEqual({
      subtotal: 25,
      shippingCost: 1,
      tax: 0,
      total: 26,
      totalKhr: 106600,
    });
  });
});

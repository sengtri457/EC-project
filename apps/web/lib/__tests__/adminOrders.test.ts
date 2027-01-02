import { describe, expect, it } from "vitest";
import {
  ALLOWED_ORDER_TRANSITIONS,
  CANONICAL_ORDER_STATUSES,
  formatPaymentMethodLabel,
  formatUsd,
  getCancelConfirmCopy,
  getOrderQuickActions,
} from "../adminOrders";

describe("adminOrders helpers", () => {
  it("exposes valid quick actions matching the backend state machine", () => {
    for (const status of CANONICAL_ORDER_STATUSES) {
      const actions = getOrderQuickActions(status);
      const allowed = ALLOWED_ORDER_TRANSITIONS[status];
      for (const action of actions) {
        expect(allowed).toContain(action.to);
      }
      expect(actions.map((a) => a.to)).toEqual(allowed);
    }
    expect(getOrderQuickActions("delivered")).toEqual([]);
    expect(getOrderQuickActions("cancelled")).toEqual([]);
  });

  it("marks destructive cancel actions for confirmation", () => {
    for (const status of ["pending_payment", "paid", "processing", "shipped"] as const) {
      const cancel = getOrderQuickActions(status).find((a) => a.to === "cancelled");
      expect(cancel?.tone).toBe("danger");
      expect(cancel?.requiresConfirm).toBe(true);
    }
  });

  it("formats payment methods and USD amounts cleanly", () => {
    expect(formatPaymentMethodLabel("khqr")).toBe("Bakong KHQR");
    expect(formatPaymentMethodLabel("cod")).toBe("Cash on Delivery");
    expect(formatPaymentMethodLabel("card")).toBe("Card");
    expect(formatPaymentMethodLabel(null)).toBe("Unknown");
    expect(formatUsd(1234.5)).toBe("$1,234.50");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(undefined)).toBe("$0.00");
  });

  it("tailors cancel confirmation copy for paid vs unpaid orders without em dashes", () => {
    const paid = getCancelConfirmCopy({
      id: "ORD-1",
      paymentStatus: "paid",
    });
    const unpaid = getCancelConfirmCopy({
      id: "ORD-2",
      paymentStatus: "pending",
    });
    expect(paid.description).toContain("refunded");
    expect(paid.confirmLabel).toContain("Refunded");
    expect(unpaid.description).toContain("restores item stock");
    expect(paid.description).not.toContain("\u2014");
    expect(unpaid.description).not.toContain("\u2014");
  });
});

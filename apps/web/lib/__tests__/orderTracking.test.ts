import { describe, expect, it } from "vitest";
import { getOrderTimeline } from "../orderTracking";

describe("getOrderTimeline", () => {
  it("uses a 3-step fulfillment timeline without Paid for COD orders", () => {
    const processing = getOrderTimeline({
      status: "processing",
      customer: { paymentMethod: "cod" } as never,
    });
    expect(processing.isCod).toBe(true);
    expect(processing.steps.map((s) => s.label)).toEqual([
      "Processing",
      "Shipped",
      "Delivered",
    ]);
    expect(processing.activeStepIndex).toBe(0);

    const shipped = getOrderTimeline({
      status: "shipped",
      customer: { paymentMethod: "cod" } as never,
    });
    expect(shipped.activeStepIndex).toBe(1);

    const delivered = getOrderTimeline({
      status: "delivered",
      customer: { paymentMethod: "cod" } as never,
    });
    expect(delivered.activeStepIndex).toBe(2);
  });

  it("uses the 5-step prepaid timeline for KHQR and card orders", () => {
    const pending = getOrderTimeline({
      status: "pending_payment",
      customer: { paymentMethod: "khqr" } as never,
    });
    expect(pending.isCod).toBe(false);
    expect(pending.steps).toHaveLength(5);
    expect(pending.activeStepIndex).toBe(0);

    const paid = getOrderTimeline({
      status: "paid",
      customer: { paymentMethod: "khqr" } as never,
    });
    expect(paid.activeStepIndex).toBe(1);

    const processing = getOrderTimeline({
      status: "processing",
      customer: { paymentMethod: "card" } as never,
    });
    expect(processing.activeStepIndex).toBe(2);
  });
});

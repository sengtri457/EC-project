import type { Order } from "@/types";

export const COD_TIMELINE_STEPS = [
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
] as const;

export const PREPAID_TIMELINE_STEPS = [
  { key: "pending_payment", label: "Pending Payment" },
  { key: "paid", label: "Paid" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
] as const;

export type OrderTimeline = {
  isCod: boolean;
  steps: ReadonlyArray<{ key: string; label: string }>;
  activeStepIndex: number;
};

export function getOrderTimeline(
  order: Pick<Order, "status" | "customer">
): OrderTimeline {
  const isCod = order.customer.paymentMethod === "cod";
  const status = order.status;

  if (isCod) {
    let activeStepIndex = 0;
    if (status === "shipped" || status === "out_for_delivery") {
      activeStepIndex = 1;
    } else if (status === "delivered") {
      activeStepIndex = 2;
    }
    return {
      isCod: true,
      steps: COD_TIMELINE_STEPS,
      activeStepIndex,
    };
  }

  let normalized = status;
  if (status === "confirmed") normalized = "processing";
  if (status === "out_for_delivery") normalized = "shipped";
  const idx = PREPAID_TIMELINE_STEPS.findIndex((step) => step.key === normalized);
  return {
    isCod: false,
    steps: PREPAID_TIMELINE_STEPS,
    activeStepIndex: idx >= 0 ? idx : 0,
  };
}

import type { CanonicalOrderStatus, Order } from "@/types";

export const CANONICAL_ORDER_STATUSES: CanonicalOrderStatus[] = [
  "pending_payment",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

export const ORDER_STATUS_LABELS: Record<CanonicalOrderStatus, string> = {
  pending_payment: "Pending Payment",
  paid: "Paid",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

// Mirrors ALLOWED_ORDER_STATUS_TRANSITIONS in apps/api/app/services/orders.py.
export const ALLOWED_ORDER_TRANSITIONS: Record<
  CanonicalOrderStatus,
  CanonicalOrderStatus[]
> = {
  pending_payment: ["paid", "cancelled"],
  paid: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "delivered", "cancelled"],
  shipped: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

export interface OrderQuickAction {
  to: CanonicalOrderStatus;
  label: string;
  tone: "primary" | "secondary" | "danger";
  requiresConfirm?: boolean;
}

export function getOrderQuickActions(
  status: CanonicalOrderStatus
): OrderQuickAction[] {
  switch (status) {
    case "pending_payment":
      return [
        { to: "paid", label: "Verify Paid", tone: "primary" },
        { to: "cancelled", label: "Cancel", tone: "danger", requiresConfirm: true },
      ];
    case "paid":
      return [
        { to: "processing", label: "Process", tone: "primary" },
        { to: "shipped", label: "Ship", tone: "secondary" },
        { to: "cancelled", label: "Cancel", tone: "danger", requiresConfirm: true },
      ];
    case "processing":
      return [
        { to: "shipped", label: "Ship", tone: "primary" },
        { to: "delivered", label: "Deliver", tone: "secondary" },
        { to: "cancelled", label: "Cancel", tone: "danger", requiresConfirm: true },
      ];
    case "shipped":
      return [
        { to: "delivered", label: "Mark Delivered", tone: "primary" },
        { to: "cancelled", label: "Cancel", tone: "danger", requiresConfirm: true },
      ];
    default:
      return [];
  }
}

export function formatPaymentMethodLabel(method?: string | null): string {
  switch ((method || "").toLowerCase()) {
    case "khqr":
      return "Bakong KHQR";
    case "cod":
      return "Cash on Delivery";
    case "card":
      return "Card";
    default:
      return method ? method.toUpperCase() : "Unknown";
  }
}

export function getCancelConfirmCopy(
  order: Pick<Order, "id" | "paymentStatus" | "payment">
): { title: string; description: string; confirmLabel: string } {
  const paymentStatus = (
    order.payment?.status ||
    order.paymentStatus ||
    "pending"
  ).toLowerCase();
  const isPaid = paymentStatus === "paid";
  return {
    title: `Cancel order ${order.id}?`,
    description: isPaid
      ? "This order is marked paid. Cancelling restores item stock to inventory and marks the payment as refunded."
      : "Cancelling restores item stock to inventory and closes this order. This action cannot be undone.",
    confirmLabel: isPaid ? "Cancel & Mark Refunded" : "Cancel Order",
  };
}

export function formatUsd(value: number | null | undefined): string {
  const safe = Number(value ?? 0);
  if (!Number.isFinite(safe)) return "$0.00";
  return `$${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatOrderTimestamp(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

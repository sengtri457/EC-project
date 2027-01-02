"use client";

import { useState } from "react";
import AdminConfirmDialog from "@/components/admin/AdminConfirmDialog";
import { adminUpdateOrderStatus } from "@/lib/api";
import {
  ORDER_STATUS_LABELS,
  getCancelConfirmCopy,
  getOrderQuickActions,
  type OrderQuickAction,
} from "@/lib/adminOrders";
import type { CanonicalOrderStatus, Order } from "@/types";

interface OrderQuickActionsProps {
  order: Order;
  onStatusUpdated: (updated: Order, message: string) => void;
  onError: (message: string) => void;
  compact?: boolean;
}

export default function OrderQuickActions({
  order,
  onStatusUpdated,
  onError,
  compact = false,
}: OrderQuickActionsProps) {
  const [busyStatus, setBusyStatus] = useState<CanonicalOrderStatus | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const currentStatus = (order.status || "pending_payment") as CanonicalOrderStatus;
  const actions = getOrderQuickActions(currentStatus);

  const executeTransition = async (target: CanonicalOrderStatus) => {
    setBusyStatus(target);
    try {
      const updated = await adminUpdateOrderStatus(order.id, target);
      setConfirmOpen(false);
      onStatusUpdated(
        updated,
        `Order ${order.id} updated to ${ORDER_STATUS_LABELS[target]}.`
      );
    } catch (err) {
      setConfirmOpen(false);
      onError(
        err instanceof Error ? err.message : "Failed to update order status."
      );
    } finally {
      setBusyStatus(null);
    }
  };

  const handleClick = (action: OrderQuickAction) => {
    if (action.requiresConfirm) {
      setConfirmOpen(true);
      return;
    }
    void executeTransition(action.to);
  };

  if (actions.length === 0) {
    return (
      <span className="inline-flex items-center text-xs font-medium text-neutral-500">
        {currentStatus === "delivered" ? "Completed" : "Closed"}
      </span>
    );
  }

  const cancelCopy = getCancelConfirmCopy(order);
  const heightClass = compact ? "min-h-9 px-2.5 text-[11px]" : "min-h-11 px-3.5 text-xs";

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {actions.map((action) => {
          const isBusy = busyStatus === action.to;
          const isDisabled = busyStatus !== null;
          let toneClass =
            "border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 hover:border-neutral-400 focus-visible:outline-[#0E0E12]";
          if (action.tone === "primary") {
            toneClass =
              "bg-[#0E0E12] text-white hover:bg-[#944434] focus-visible:outline-[#0E0E12]";
          } else if (action.tone === "danger") {
            toneClass =
              "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 hover:border-red-300 focus-visible:outline-red-700";
          }

          return (
            <button
              key={action.to}
              type="button"
              disabled={isDisabled}
              onClick={() => handleClick(action)}
              className={`inline-flex items-center rounded-xl font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap cursor-pointer ${heightClass} ${toneClass}`}
            >
              {isBusy ? "Updating..." : action.label}
            </button>
          );
        })}
      </div>

      <AdminConfirmDialog
        open={confirmOpen}
        title={cancelCopy.title}
        description={cancelCopy.description}
        confirmLabel={cancelCopy.confirmLabel}
        tone="danger"
        busy={busyStatus === "cancelled"}
        onConfirm={() => void executeTransition("cancelled")}
        onCancel={() => {
          if (busyStatus === null) setConfirmOpen(false);
        }}
      />
    </>
  );
}

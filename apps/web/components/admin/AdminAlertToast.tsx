"use client";

import Link from "next/link";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import { getAlertEventLabel } from "@/lib/adminAlerts";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";

export default function AdminAlertToast() {
  const { activeToast, markAsRead, dismissToast } = useAdminAlerts();

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 sm:left-auto sm:w-[360px]"
    >
      {activeToast && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 text-neutral-900 shadow-xl">
          <AdminStatusBadge
            size="sm"
            status={
              activeToast.eventType === "payment_confirmed"
                ? "delivered"
                : "pending_payment"
            }
            label={getAlertEventLabel(activeToast.eventType)}
          />
          <p className="mt-2 break-all font-mono text-xs font-semibold text-neutral-900">
            {activeToast.orderCode}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600">
            {activeToast.message}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <Link
              href={`/admin/orders/${encodeURIComponent(activeToast.orderCode)}`}
              onClick={() => {
                void markAsRead(activeToast.id);
                dismissToast();
              }}
              className="inline-flex min-h-11 items-center rounded-xl bg-[#0E0E12] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#944434]"
            >
              View Order
            </Link>
            <button
              type="button"
              onClick={dismissToast}
              className="min-h-11 rounded-xl border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

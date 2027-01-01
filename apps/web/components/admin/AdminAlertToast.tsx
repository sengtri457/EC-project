"use client";

import Link from "next/link";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import { ALERT_EVENT_CLASSES, getAlertEventLabel } from "@/lib/adminAlerts";

export default function AdminAlertToast() {
  const { activeToast, markAsRead, dismissToast } = useAdminAlerts();

  // The live region stays mounted so screen readers announce each new toast.
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 sm:left-auto sm:w-[360px]"
    >
      {activeToast && (
        <div className="border-2 border-ink bg-paper p-4 text-ink shadow-md">
          <span
            className={`inline-block border px-1.5 py-0.5 text-[11px] font-mono font-semibold ${ALERT_EVENT_CLASSES[activeToast.eventType]}`}
          >
            {getAlertEventLabel(activeToast.eventType)}
          </span>
          <p className="mt-1.5 break-all font-mono text-xs font-semibold">
            {activeToast.orderCode}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            {activeToast.message}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <Link
              href={`/admin/orders/${encodeURIComponent(activeToast.orderCode)}`}
              onClick={() => {
                void markAsRead(activeToast.id);
                dismissToast();
              }}
              className="type-label inline-flex min-h-11 items-center bg-ink px-4 text-[11px] tracking-wider text-paper hover:bg-terracotta transition-colors"
            >
              View Order
            </Link>
            <button
              type="button"
              onClick={dismissToast}
              className="type-label min-h-11 border border-border-strong px-4 text-[11px] tracking-wider hover:border-ink cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

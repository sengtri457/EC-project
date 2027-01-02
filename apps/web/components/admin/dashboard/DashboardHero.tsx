"use client";

import Link from "next/link";
import { formatUsd } from "@/lib/adminOrders";
import type { AdminRealtimeStatus } from "@/types";

const REALTIME_LABELS: Record<AdminRealtimeStatus, string> = {
  connecting: "Connecting",
  live: "Live Alerts",
  polling: "Auto-refresh",
  error: "Alerts Offline",
};

interface DashboardHeroProps {
  paidRevenue: number;
  refundedAmount: number;
  realtimeStatus: AdminRealtimeStatus;
  refreshing: boolean;
  onRefresh: () => void;
}

export default function DashboardHero({
  paidRevenue,
  refundedAmount,
  realtimeStatus,
  refreshing,
  onRefresh,
}: DashboardHeroProps) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-neutral-800 bg-[#0E0E12] p-6 text-white shadow-sm sm:p-8 lg:p-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#944434]/40 bg-[#944434]/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#F2B8A6]">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              realtimeStatus === "live"
                ? "bg-emerald-400"
                : realtimeStatus === "error"
                  ? "bg-red-400"
                  : "bg-amber-300"
            }`}
            aria-hidden="true"
          />
          {REALTIME_LABELS[realtimeStatus]}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-neutral-100 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>

          <Link
            href="/admin/orders"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#944434] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#7E3729] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <span>Orders Pipeline</span>
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Dashboard
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-300">
            Store performance, recognized paid sales, recent orders, and inventory alerts from PostgreSQL.
          </p>
        </div>

        <div className="w-full shrink-0 rounded-2xl border border-white/10 bg-white/[0.06] p-5 sm:w-72">
          <p className="text-[11px] font-bold uppercase tracking-widest text-neutral-300">
            Gross Paid Revenue
          </p>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-white tabular-nums">
            {formatUsd(paidRevenue)}
          </p>
          <p className="mt-2 text-xs text-neutral-300">
            Refunded cancelled orders: {formatUsd(refundedAmount)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            Cash on Delivery revenue is counted on delivery.
          </p>
        </div>
      </div>
    </section>
  );
}

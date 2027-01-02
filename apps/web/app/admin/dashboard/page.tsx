"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AdminStatCard from "@/components/admin/AdminStatCard";
import DashboardHero from "@/components/admin/dashboard/DashboardHero";
import LowStockCard from "@/components/admin/dashboard/LowStockCard";
import RecentOrdersCard from "@/components/admin/dashboard/RecentOrdersCard";
import SalesTrajectoryChart from "@/components/admin/dashboard/SalesTrajectoryChart";
import TopProductsCard from "@/components/admin/dashboard/TopProductsCard";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import { adminGetDashboard } from "@/lib/api";
import { formatUsd } from "@/lib/adminOrders";
import type { AdminAnalyticsRange, AdminDashboardResponse } from "@/types";

export default function AdminDashboardPage() {
  const { orderEventVersion, realtimeStatus } = useAdminAlerts();
  const [range, setRange] = useState<AdminAnalyticsRange>("30d");
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestLoadRef = useRef(0);
  const handledEventRef = useRef(orderEventVersion);

  const loadDashboard = useCallback(
    async (targetRange: AdminAnalyticsRange, { silent = false } = {}) => {
      const loadId = ++latestLoadRef.current;
      const isCurrent = () => loadId === latestLoadRef.current;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      try {
        const result = await adminGetDashboard({ range: targetRange });
        if (!isCurrent()) return;
        setData(result);
        setError(null);
      } catch (err) {
        if (!isCurrent()) return;
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load dashboard analytics."
          );
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    []
  );

  const handleRangeChange = (nextRange: AdminAnalyticsRange) => {
    if (nextRange === range) return;
    setRange(nextRange);
    setLoading(true);
    setError(null);
  };

  useEffect(() => {
    let cancelled = false;
    const loadId = ++latestLoadRef.current;
    adminGetDashboard({ range })
      .then((result) => {
        if (cancelled || loadId !== latestLoadRef.current) return;
        setData(result);
        setError(null);
      })
      .catch((err) => {
        if (cancelled || loadId !== latestLoadRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load dashboard analytics."
        );
      })
      .finally(() => {
        if (!cancelled && loadId === latestLoadRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  useEffect(() => {
    if (handledEventRef.current === orderEventVersion) return;
    handledEventRef.current = orderEventVersion;
    let cancelled = false;
    const loadId = ++latestLoadRef.current;
    adminGetDashboard({ range })
      .then((result) => {
        if (cancelled || loadId !== latestLoadRef.current) return;
        setData(result);
        setError(null);
      })
      .catch(() => {
        // Keep current metrics visible if a background refresh fails.
      });
    return () => {
      cancelled = true;
    };
  }, [orderEventVersion, range]);

  const summary = data?.summary;
  const threshold = summary?.lowStockThreshold ?? 5;

  return (
    <div className="space-y-6 pb-6 sm:space-y-8">
      <DashboardHero
        paidRevenue={summary?.paidRevenue ?? 0}
        refundedAmount={summary?.refundedAmount ?? 0}
        realtimeStatus={realtimeStatus}
        refreshing={loading || refreshing}
        onRefresh={() => void loadDashboard(range, { silent: Boolean(data) })}
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-xs text-red-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard(range)}
            className="min-h-11 rounded-xl border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          title="Paid Revenue (All Time)"
          value={formatUsd(summary?.paidRevenue)}
          subtext={
            summary
              ? `${summary.paidOrders} paid orders, ${summary.cancelledOrders} cancelled`
              : undefined
          }
          icon="currency"
          loading={loading}
        />

        <AdminStatCard
          title="Total Orders"
          value={(summary?.totalOrders ?? 0).toLocaleString("en-US")}
          subtext={
            summary
              ? `${summary.processingOrders} processing, ${summary.shippedOrders} shipped, ${summary.deliveredOrders} delivered`
              : undefined
          }
          icon="orders"
          loading={loading}
        />

        <AdminStatCard
          title="Awaiting Payment"
          value={summary?.pendingPaymentOrders ?? 0}
          subtext={
            summary
              ? `COD to collect: ${formatUsd(summary.unpaidCodTotal)} (${summary.unpaidCodCount} orders)`
              : undefined
          }
          icon="currency"
          loading={loading}
        />

        <AdminStatCard
          title="Low Stock Alerts"
          value={summary?.lowStockProducts ?? 0}
          valueSuffix="Products"
          badgeText={
            summary && summary.lowStockProducts > 0 ? "Low Stock" : undefined
          }
          badgeTone="danger"
          subtext={
            summary
              ? `${summary.lowStockSizes} sizes <= ${threshold}, ${summary.outOfStockProducts} out of stock`
              : undefined
          }
          icon="alert"
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SalesTrajectoryChart
            sales={data?.sales ?? null}
            range={range}
            loading={loading}
            error={error}
            onRangeChange={handleRangeChange}
            onRetry={() => void loadDashboard(range)}
          />
        </div>
        <div className="lg:col-span-1">
          <RecentOrdersCard
            orders={data?.recentOrders ?? []}
            loading={loading}
            error={error}
            onRetry={() => void loadDashboard(range)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TopProductsCard
            products={data?.topProducts ?? []}
            range={range}
            loading={loading}
            error={error}
            onRetry={() => void loadDashboard(range)}
          />
        </div>
        <div className="lg:col-span-1">
          <LowStockCard
            items={data?.lowStockItems ?? []}
            threshold={threshold}
            loading={loading}
            error={error}
            onRetry={() => void loadDashboard(range)}
          />
        </div>
      </div>
    </div>
  );
}

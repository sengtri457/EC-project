"use client";

import { useState } from "react";
import { formatUsd } from "@/lib/adminOrders";
import type { AdminAnalyticsRange, AdminSalesAnalytics } from "@/types";

const RANGE_OPTIONS: Array<{ key: AdminAnalyticsRange; label: string }> = [
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
];

const CHART_WIDTH = 720;
const CHART_HEIGHT = 260;
const PAD_LEFT = 56;
const PAD_RIGHT = 18;
const PAD_TOP = 18;
const PAD_BOTTOM = 36;

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function niceUpperBound(maxVal: number): number {
  if (maxVal <= 0) return 100;
  const rawStep = maxVal / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / mag;
  const step =
    normalized <= 1
      ? mag
      : normalized <= 2
        ? 2 * mag
        : normalized <= 5
          ? 5 * mag
          : 10 * mag;
  return step * 4;
}

interface SalesTrajectoryChartProps {
  sales: AdminSalesAnalytics | null;
  range: AdminAnalyticsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (nextRange: AdminAnalyticsRange) => void;
  onRetry: () => void;
}

export default function SalesTrajectoryChart({
  sales,
  range,
  loading,
  error,
  onRangeChange,
  onRetry,
}: SalesTrajectoryChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const points = sales?.dailySales ?? [];
  const hasSales =
    points.length > 0 && points.some((p) => p.revenue > 0 || p.orders > 0);
  const maxRevenue = Math.max(...points.map((p) => p.revenue), 0);
  const yMax = niceUpperBound(maxRevenue);

  const innerW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const coords = points.map((point, idx) => {
    const x =
      points.length <= 1
        ? PAD_LEFT + innerW / 2
        : PAD_LEFT + (idx / (points.length - 1)) * innerW;
    const y = PAD_TOP + innerH - (point.revenue / yMax) * innerH;
    return { x, y, point };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(PAD_TOP + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(PAD_TOP + innerH).toFixed(1)} Z`
      : "";

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    value: yMax * ratio,
    y: PAD_TOP + innerH - ratio * innerH,
  }));

  const labelStep = Math.max(1, Math.ceil(points.length / 6));
  const xLabelIndices = new Set<number>();
  for (let i = 0; i < points.length; i += labelStep) {
    xLabelIndices.add(i);
  }
  if (points.length > 0) xLabelIndices.add(points.length - 1);

  const activePoint =
    activeIndex !== null && coords[activeIndex] ? coords[activeIndex] : null;
  const colWidth = points.length > 1 ? innerW / (points.length - 1) : innerW;

  return (
    <section className="flex h-full flex-col rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight text-neutral-900">
            Sales Trajectory
          </h2>
          <p className="mt-0.5 text-xs text-neutral-600">
            Daily recognized paid sales ({sales?.timezone || "Asia/Phnom_Penh"}). COD counts on delivery.
          </p>
        </div>

        <div
          role="group"
          aria-label="Sales chart timeframe"
          className="inline-flex items-center gap-1 self-start rounded-xl border border-neutral-200 bg-neutral-100 p-1 sm:self-auto"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setActiveIndex(null);
                  onRangeChange(opt.key);
                }}
                className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] cursor-pointer ${
                  active
                    ? "bg-[#0E0E12] text-white shadow-xs"
                    : "text-neutral-700 hover:bg-white/70 hover:text-neutral-900"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-neutral-100 bg-neutral-50 p-3.5 sm:grid-cols-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
            Period Revenue
          </p>
          <p className="mt-0.5 text-lg font-bold text-neutral-900 tabular-nums">
            {loading ? "-" : formatUsd(sales?.grossRevenue)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
            Paid Orders
          </p>
          <p className="mt-0.5 text-lg font-bold text-neutral-900 tabular-nums">
            {loading ? "-" : (sales?.paidOrders ?? 0).toLocaleString("en-US")}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
            Avg. Order Value
          </p>
          <p className="mt-0.5 text-lg font-bold text-neutral-900 tabular-nums">
            {loading ? "-" : formatUsd(sales?.averageOrderValue)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
            Window
          </p>
          <p className="mt-1 truncate font-mono text-xs font-medium text-neutral-700">
            {sales ? `${formatShortDate(sales.from)} to ${formatShortDate(sales.to)}` : "-"}
          </p>
        </div>
      </div>

      <div className="mt-4 flex min-h-7 items-center justify-between gap-2 text-xs text-neutral-600">
        <span className="inline-flex items-center gap-2 font-medium">
          <span className="h-2.5 w-2.5 rounded-full bg-[#944434]" aria-hidden="true" />
          Daily Gross Sales (USD)
        </span>
        {activePoint && (
          <span
            aria-live="polite"
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-neutral-900 tabular-nums"
          >
            {formatShortDate(activePoint.point.date)}: {formatUsd(activePoint.point.revenue)} (
            {activePoint.point.orders} {activePoint.point.orders === 1 ? "order" : "orders"})
          </span>
        )}
      </div>

      <div className="mt-2 flex-1">
        {loading ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-neutral-100 bg-neutral-50">
            <p className="text-xs font-medium text-neutral-500">Loading sales analytics...</p>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex h-64 flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-6 text-center"
          >
            <p className="text-sm font-semibold text-red-900">
              Unable to load sales analytics
            </p>
            <p className="mt-1 text-xs text-red-700">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 min-h-11 rounded-xl border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !hasSales ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-neutral-100 bg-neutral-50 p-6 text-center">
            <p className="text-sm font-semibold text-neutral-800">
              No recognized paid sales in this period
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Paid KHQR, Card, and delivered COD orders within the selected window appear here.
            </p>
          </div>
        ) : (
          <div
            className="w-full overflow-hidden rounded-xl"
            onMouseLeave={() => setActiveIndex(null)}
          >
            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              className="h-64 w-full select-none"
              role="img"
              aria-label={`Daily paid sales chart from ${sales?.from} to ${sales?.to}`}
            >
              <defs>
                <linearGradient id="salesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#944434" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#944434" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {yTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={PAD_LEFT}
                    y1={tick.y}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y2={tick.y}
                    stroke="#E5E7EB"
                    strokeDasharray={tick.value === 0 ? undefined : "4 4"}
                    strokeWidth={1}
                  />
                  <text
                    x={PAD_LEFT - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#6B7280"
                    className="font-mono"
                  >
                    ${tick.value >= 1000 ? `${(tick.value / 1000).toFixed(1)}k` : Number.isInteger(tick.value) ? tick.value : tick.value.toFixed(1)}
                  </text>
                </g>
              ))}

              <path d={areaPath} fill="url(#salesAreaGrad)" />
              <path
                d={linePath}
                fill="none"
                stroke="#944434"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {activePoint && (
                <>
                  <line
                    x1={activePoint.x}
                    y1={PAD_TOP}
                    x2={activePoint.x}
                    y2={PAD_TOP + innerH}
                    stroke="#944434"
                    strokeOpacity="0.35"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r={5}
                    fill="#944434"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                </>
              )}

              {coords.map((c, idx) =>
                xLabelIndices.has(idx) ? (
                  <text
                    key={c.point.date}
                    x={c.x}
                    y={CHART_HEIGHT - 12}
                    textAnchor={
                      idx === 0
                        ? "start"
                        : idx === coords.length - 1
                          ? "end"
                          : "middle"
                    }
                    fontSize="10"
                    fill="#6B7280"
                    className="font-mono"
                  >
                    {formatShortDate(c.point.date)}
                  </text>
                ) : null
              )}

              {coords.map((c, idx) => (
                <rect
                  key={`hit-${c.point.date}`}
                  x={Math.max(PAD_LEFT, c.x - colWidth / 2)}
                  y={PAD_TOP}
                  width={Math.max(8, colWidth)}
                  height={innerH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${formatShortDate(c.point.date)}: ${formatUsd(c.point.revenue)}, ${c.point.orders} paid orders`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  onBlur={() => setActiveIndex(null)}
                  className="cursor-crosshair outline-none"
                />
              ))}
            </svg>

            <table className="sr-only">
              <caption>Daily sales data</caption>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Revenue (USD)</th>
                  <th>Paid Orders</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.date}>
                    <td>{p.date}</td>
                    <td>{p.revenue.toFixed(2)}</td>
                    <td>{p.orders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

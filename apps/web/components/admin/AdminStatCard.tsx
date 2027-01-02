"use client";

export type AdminStatIcon = "currency" | "orders" | "products" | "alert";

interface AdminStatCardProps {
  title: string;
  value: string | number;
  valueSuffix?: string;
  subtext?: string;
  badgeText?: string;
  badgeTone?: "danger" | "warning" | "neutral";
  icon?: AdminStatIcon;
  loading?: boolean;
}

const ICON_BADGE_CLASSES: Record<AdminStatIcon, string> = {
  currency: "bg-[#FBF2EE] text-[#944434]",
  orders: "bg-neutral-100 text-neutral-800",
  products: "bg-emerald-50 text-emerald-700",
  alert: "bg-red-50 text-red-700",
};

const PILL_CLASSES = {
  danger: "bg-red-50 text-red-700 border-red-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  neutral: "bg-neutral-100 text-neutral-700 border-neutral-200",
} as const;

function StatIconSvg({ icon }: { icon: AdminStatIcon }) {
  switch (icon) {
    case "currency":
      return (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    case "orders":
      return (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
        </svg>
      );
    case "products":
      return (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      );
    case "alert":
      return (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      );
  }
}

export default function AdminStatCard({
  title,
  value,
  valueSuffix,
  subtext,
  badgeText,
  badgeTone = "danger",
  icon,
  loading = false,
}: AdminStatCardProps) {
  if (loading) {
    return (
      <div className="flex min-h-[144px] flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded bg-neutral-200" />
            <div className="h-8 w-8 rounded-full bg-neutral-100" />
          </div>
          <div className="h-7 w-28 rounded bg-neutral-200" />
        </div>
        <div className="mt-4 h-3 w-36 rounded bg-neutral-100" />
      </div>
    );
  }

  return (
    <div className="flex min-h-[144px] flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs transition-shadow duration-200 hover:shadow-sm">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-bold uppercase tracking-wider text-neutral-500">
            {title}
          </p>
          {icon && (
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${ICON_BADGE_CLASSES[icon]}`}
            >
              <StatIconSvg icon={icon} />
            </div>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-baseline gap-2">
          <p className="text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
            {value}
            {valueSuffix && (
              <span className="ml-1 text-sm font-semibold text-neutral-600">
                {valueSuffix}
              </span>
            )}
          </p>
          {badgeText && (
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${PILL_CLASSES[badgeTone]}`}
            >
              {badgeText}
            </span>
          )}
        </div>
      </div>

      {subtext && (
        <p className="mt-3 border-t border-neutral-100 pt-2.5 text-xs text-neutral-600">
          {subtext}
        </p>
      )}
    </div>
  );
}

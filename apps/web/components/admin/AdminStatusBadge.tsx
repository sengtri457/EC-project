"use client";

type StatusTone =
  | "amber"
  | "blue"
  | "indigo"
  | "sky"
  | "emerald"
  | "red"
  | "neutral";

const TONE_CLASSES: Record<StatusTone, { wrap: string; dot: string }> = {
  amber: {
    wrap: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-600",
  },
  blue: {
    wrap: "bg-blue-50 text-blue-800 border-blue-200",
    dot: "bg-blue-600",
  },
  indigo: {
    wrap: "bg-indigo-50 text-indigo-800 border-indigo-200",
    dot: "bg-indigo-600",
  },
  sky: {
    wrap: "bg-sky-50 text-sky-800 border-sky-200",
    dot: "bg-sky-600",
  },
  emerald: {
    wrap: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-600",
  },
  red: {
    wrap: "bg-red-50 text-red-800 border-red-200",
    dot: "bg-red-600",
  },
  neutral: {
    wrap: "bg-neutral-100 text-neutral-700 border-neutral-200",
    dot: "bg-neutral-500",
  },
};

function resolveTone(status: string): StatusTone {
  switch (status.toLowerCase().trim()) {
    case "pending_payment":
    case "pending":
    case "low_stock":
      return "amber";
    case "paid":
      return "blue";
    case "processing":
      return "indigo";
    case "shipped":
      return "sky";
    case "delivered":
    case "active":
    case "in_stock":
    case "live":
      return "emerald";
    case "cancelled":
    case "failed":
    case "expired":
    case "out_of_stock":
    case "error":
      return "red";
    case "inactive":
    case "refunded":
    default:
      return "neutral";
  }
}

function formatFallbackLabel(status: string): string {
  return status
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

interface AdminStatusBadgeProps {
  status: string;
  label?: string;
  size?: "sm" | "md";
}

export default function AdminStatusBadge({
  status,
  label,
  size = "md",
}: AdminStatusBadgeProps) {
  const tone = TONE_CLASSES[resolveTone(status)];
  const sizeClass =
    size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${sizeClass} ${tone.wrap}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`}
        aria-hidden="true"
      />
      <span>{label || formatFallbackLabel(status)}</span>
    </span>
  );
}

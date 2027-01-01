import type { AdminAlert, AdminAlertEventType } from "@/types";

export function mergeIncomingAlerts(
  existing: AdminAlert[],
  incoming: AdminAlert[],
  maxItems = 50
): AdminAlert[] {
  const byId = new Map<number, AdminAlert>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      if (bTime !== aTime) return bTime - aTime;
      return b.id - a.id;
    })
    .slice(0, maxItems);
}

export const ALERT_EVENT_CLASSES: Record<AdminAlertEventType, string> = {
  order_created: "border-terracotta/40 bg-terracotta/10 text-terracotta-dark",
  payment_confirmed: "border-sage/40 bg-sage/10 text-sage",
};

export function getAlertEventLabel(eventType: AdminAlertEventType): string {
  return eventType === "payment_confirmed" ? "Payment Confirmed" : "New Order";
}

export function formatAlertRelativeTime(
  isoValue?: string | null,
  nowMs: number = Date.now()
): string {
  if (!isoValue) return "";
  const ts = Date.parse(isoValue);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function playAdminAlertChime(): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore autoplay restrictions before first user interaction.
  }
}

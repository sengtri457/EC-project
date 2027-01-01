import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatAlertRelativeTime,
  getAlertEventLabel,
  mergeIncomingAlerts,
} from "../adminAlerts";
import type { AdminAlert } from "@/types";

function makeAlert(overrides: Partial<AdminAlert>): AdminAlert {
  return {
    id: 1,
    orderId: 10,
    eventType: "order_created",
    title: "New order: ORD-1",
    message: "Sophea placed a KHQR order for $50.00.",
    orderCode: "ORD-1",
    orderStatus: "pending_payment",
    paymentMethod: "khqr",
    amountUsd: 50,
    amountKhr: 205000,
    customerName: "Sophea",
    isRead: false,
    readAt: null,
    telegramSentAt: null,
    telegramError: null,
    createdAt: "2026-12-30T12:00:00Z",
    ...overrides,
  };
}

describe("adminAlerts helpers", () => {
  it("deduplicates and sorts alerts newest-first", () => {
    const existing = [
      makeAlert({ id: 1, createdAt: "2026-12-30T12:00:00Z" }),
      makeAlert({ id: 2, createdAt: "2026-12-30T12:05:00Z" }),
    ];
    const incoming = [
      makeAlert({ id: 2, isRead: true, createdAt: "2026-12-30T12:05:00Z" }),
      makeAlert({ id: 3, createdAt: "2026-12-30T12:10:00Z" }),
    ];
    const merged = mergeIncomingAlerts(existing, incoming);
    expect(merged.map((a) => a.id)).toEqual([3, 2, 1]);
    expect(merged.find((a) => a.id === 2)?.isRead).toBe(true);
  });

  it("maps event types to concise labels", () => {
    expect(getAlertEventLabel("order_created")).toBe("New Order");
    expect(getAlertEventLabel("payment_confirmed")).toBe("Payment Confirmed");
  });

  it("formats relative timestamps cleanly", () => {
    const nowMs = Date.parse("2026-12-30T12:05:00Z");
    expect(formatAlertRelativeTime("2026-12-30T12:04:40Z", nowMs)).toBe("Just now");
    expect(formatAlertRelativeTime("2026-12-30T12:02:00Z", nowMs)).toBe("3m ago");
    expect(formatAlertRelativeTime("2026-12-30T10:05:00Z", nowMs)).toBe("2h ago");
    expect(formatAlertRelativeTime(null, nowMs)).toBe("");
  });
});

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

describe("AdminAlertsContext wiring", () => {
  it("subscribes to Supabase Broadcast with fallback polling and cleans up", () => {
    const ctx = readWeb("context/AdminAlertsContext.tsx");
    expect(ctx).toContain("createClient");
    expect(ctx).toContain("adminGetRealtimeConfig");
    expect(ctx).toContain("adminGetAlerts");
    expect(ctx).toContain("removeChannel");
    expect(ctx).toContain("visibilityState");
    expect(ctx).toContain("playAdminAlertChime");
    expect(ctx).not.toContain("postgres_changes");
  });
});

describe("admin alerts UI wiring", () => {
  it("wires provider, alerts panel, toast, and live order refresh without em dashes", () => {
    const guard = readWeb("components/admin/AdminGuard.tsx");
    const panel = readWeb("components/admin/AdminAlertsPanel.tsx");
    const toast = readWeb("components/admin/AdminAlertToast.tsx");
    const ordersPage = readWeb("app/admin/orders/page.tsx");
    const orderDetailPage = readWeb("app/admin/orders/[id]/page.tsx");

    expect(guard).toContain("AdminAlertsProvider");
    expect(guard).toContain("AdminAlertsPanel");
    expect(guard).toContain("AdminAlertToast");
    expect(panel).toContain("Escape");
    expect(panel).toContain("adminSendTestTelegramAlert");
    expect(panel).toContain("markAllAsRead");
    expect(toast).toContain("/admin/orders/");
    expect(ordersPage).toContain("useAdminAlerts");
    expect(ordersPage).toContain("orderEventVersion");
    expect(orderDetailPage).toContain("useAdminAlerts");
    expect(orderDetailPage).toContain("lastEventOrderCode");

    for (const src of [panel, toast]) {
      expect(src).not.toContain("\u2014");
    }
  });
});

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import {
  ALERT_EVENT_CLASSES,
  formatAlertRelativeTime,
  getAlertEventLabel,
} from "@/lib/adminAlerts";
import { adminSendTestTelegramAlert } from "@/lib/api";

const CONNECTION_LABELS = {
  connecting: "Connecting",
  live: "Live",
  polling: "Auto-refresh",
  error: "Offline",
} as const;

export default function AdminAlertsPanel() {
  const {
    alerts,
    unreadCount,
    loading,
    error,
    telegramConfigured,
    realtimeStatus,
    soundEnabled,
    refreshAlerts,
    markAsRead,
    markAllAsRead,
    toggleSound,
  } = useAdminAlerts();

  const [open, setOpen] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const handleToggle = () => {
    if (!open) {
      setFeedback(null);
      void refreshAlerts();
    }
    setOpen(!open);
  };

  const handleMarkAllRead = async () => {
    setFeedback(null);
    try {
      await markAllAsRead();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not mark alerts as read."
      );
    }
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    setFeedback(null);
    try {
      await adminSendTestTelegramAlert();
      setFeedback("Test message sent to Telegram.");
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not send the test message."
      );
    } finally {
      setTestingTelegram(false);
    }
  };

  return (
    <div ref={containerRef} className="sm:relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0 ? `Alerts, ${unreadCount} unread` : "Alerts"
        }
        className="type-label inline-flex min-h-11 items-center gap-2 border border-paper/30 px-3 text-[11px] tracking-wider text-paper hover:bg-paper hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
      >
        Alerts
        {unreadCount > 0 && (
          <span className="bg-terracotta px-1.5 py-1 font-mono text-[11px] leading-none text-paper tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Order alerts"
          className="absolute inset-x-3 top-full z-50 mt-2 border-2 border-ink bg-paper text-ink shadow-md sm:left-auto sm:right-0 sm:w-[400px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border bg-surface px-4 py-2">
            <div>
              <p className="type-label text-xs tracking-wider">Order Alerts</p>
              <p className="mt-0.5 text-[11px] font-mono">
                {CONNECTION_LABELS[realtimeStatus]} / Telegram{" "}
                {telegramConfigured ? "on" : "off"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="min-h-11 px-2 text-xs font-mono underline underline-offset-4 hover:text-terracotta-dark cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className="min-h-11 px-2 text-xs font-mono underline underline-offset-4 hover:text-terracotta-dark cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 border-b border-border px-4 py-2"
            >
              <p className="text-xs text-terracotta-dark">{error}</p>
              <button
                type="button"
                onClick={() => void refreshAlerts()}
                className="type-label min-h-11 shrink-0 border border-border-strong px-3 text-[11px] tracking-wider hover:border-ink cursor-pointer"
              >
                Try Again
              </button>
            </div>
          )}

          {loading ? (
            <p className="px-4 py-8 text-center text-xs font-mono text-ink-soft">
              Loading order alerts...
            </p>
          ) : alerts.length > 0 ? (
            <ul className="max-h-[360px] divide-y divide-border overflow-y-auto">
              {alerts.map((alert) => (
                <li key={alert.id}>
                  <Link
                    href={`/admin/orders/${encodeURIComponent(alert.orderCode)}`}
                    onClick={() => {
                      if (!alert.isRead) void markAsRead(alert.id);
                      setOpen(false);
                    }}
                    className="block px-4 py-3 hover:bg-canvas transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`border px-1.5 py-0.5 text-[11px] font-mono font-semibold ${ALERT_EVENT_CLASSES[alert.eventType]}`}
                      >
                        {getAlertEventLabel(alert.eventType)}
                      </span>
                      <span className="text-[11px] font-mono text-ink-soft tabular-nums">
                        {!alert.isRead && (
                          <span className="font-semibold text-ink">Unread, </span>
                        )}
                        {formatAlertRelativeTime(alert.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`mt-1.5 break-all font-mono text-xs ${alert.isRead ? "" : "font-semibold"}`}
                    >
                      {alert.orderCode}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                      {alert.message}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            !error && (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium">No alerts yet</p>
                <p className="mt-1 text-xs text-ink-soft">
                  New orders and confirmed KHQR payments appear here.
                </p>
              </div>
            )
          )}

          <div className="space-y-2 border-t border-border bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSound}
                aria-pressed={soundEnabled}
                className="type-label min-h-11 border border-border-strong bg-paper px-3 text-[11px] tracking-wider hover:border-ink cursor-pointer"
              >
                Sound: {soundEnabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={handleTestTelegram}
                disabled={testingTelegram || !telegramConfigured}
                className="type-label min-h-11 bg-ink px-3 text-[11px] tracking-wider text-paper hover:bg-terracotta transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {testingTelegram ? "Sending..." : "Test Telegram"}
              </button>
            </div>
            {!loading && !error && !telegramConfigured && (
              <p className="text-xs">
                To turn on Telegram, set the bot token and chat IDs on the API
                server.
              </p>
            )}
            <p role="status" className="text-xs font-medium empty:hidden">
              {feedback}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

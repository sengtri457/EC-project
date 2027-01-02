"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAdminAlerts } from "@/context/AdminAlertsContext";
import {
  formatAlertRelativeTime,
  getAlertEventLabel,
} from "@/lib/adminAlerts";
import { adminSendTestTelegramAlert } from "@/lib/api";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";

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
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] cursor-pointer whitespace-nowrap"
      >
        <svg className="h-4 w-4 shrink-0 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        <span className="hidden md:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#944434] px-1.5 py-0.5 font-mono text-[11px] leading-none text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Order alerts"
          className="fixed inset-x-3 top-20 z-50 mt-1 overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-neutral-100 bg-neutral-50 px-4 py-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                Order Alerts
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-neutral-600">
                {CONNECTION_LABELS[realtimeStatus]} / Telegram{" "}
                {telegramConfigured ? "on" : "off"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="min-h-11 rounded-lg px-2 text-xs font-medium text-[#944434] underline underline-offset-4 hover:text-[#7E3729] cursor-pointer"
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
                className="min-h-11 rounded-lg px-2 text-xs font-medium text-neutral-600 underline underline-offset-4 hover:text-neutral-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-4 py-2.5"
            >
              <p className="text-xs text-red-800">{error}</p>
              <button
                type="button"
                onClick={() => void refreshAlerts()}
                className="min-h-11 shrink-0 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
              >
                Try Again
              </button>
            </div>
          )}

          {loading ? (
            <p className="px-4 py-8 text-center text-xs text-neutral-500">
              Loading order alerts...
            </p>
          ) : alerts.length > 0 ? (
            <ul className="max-h-[360px] divide-y divide-neutral-100 overflow-y-auto">
              {alerts.map((alert) => (
                <li key={alert.id}>
                  <Link
                    href={`/admin/orders/${encodeURIComponent(alert.orderCode)}`}
                    onClick={() => {
                      if (!alert.isRead) void markAsRead(alert.id);
                      setOpen(false);
                    }}
                    className={`block px-4 py-3 transition-colors hover:bg-neutral-50 ${
                      alert.isRead ? "bg-white" : "bg-[#FBF2EE]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <AdminStatusBadge
                        size="sm"
                        status={
                          alert.eventType === "payment_confirmed"
                            ? "delivered"
                            : "pending_payment"
                        }
                        label={getAlertEventLabel(alert.eventType)}
                      />
                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                        {!alert.isRead && (
                          <span className="font-semibold text-[#944434]">
                            Unread,{" "}
                          </span>
                        )}
                        {formatAlertRelativeTime(alert.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`mt-1.5 break-all font-mono text-xs text-neutral-900 ${
                        alert.isRead ? "" : "font-semibold"
                      }`}
                    >
                      {alert.orderCode}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-neutral-600">
                      {alert.message}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            !error && (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-semibold text-neutral-800">
                  No alerts yet
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  New orders and confirmed KHQR payments appear here.
                </p>
              </div>
            )
          )}

          <div className="space-y-2 border-t border-neutral-100 bg-neutral-50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSound}
                aria-pressed={soundEnabled}
                className="min-h-11 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 cursor-pointer"
              >
                Sound: {soundEnabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={handleTestTelegram}
                disabled={testingTelegram || !telegramConfigured}
                className="min-h-11 rounded-xl bg-[#0E0E12] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#944434] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {testingTelegram ? "Sending..." : "Test Telegram"}
              </button>
            </div>
            {!loading && !error && !telegramConfigured && (
              <p className="text-xs text-neutral-600">
                To turn on Telegram, set the bot token and chat IDs on the API
                server.
              </p>
            )}
            <p role="status" className="text-xs font-medium text-neutral-800 empty:hidden">
              {feedback}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

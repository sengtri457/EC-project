"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from "@supabase/supabase-js";
import {
  adminGetAlerts,
  adminGetRealtimeConfig,
  adminMarkAlertRead,
  adminMarkAllAlertsRead,
} from "@/lib/api";
import { mergeIncomingAlerts, playAdminAlertChime } from "@/lib/adminAlerts";
import { getStorageItem, setStorageItem } from "@/lib/storage";
import type {
  AdminAlert,
  AdminBroadcastSignal,
  AdminRealtimeStatus,
} from "@/types";

const SOUND_STORAGE_KEY = "clothesdev_admin_alert_sound";
const POLL_INTERVAL_MS = 15000;
const TOAST_DURATION_MS = 8000;

interface AdminAlertsContextValue {
  alerts: AdminAlert[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  telegramConfigured: boolean;
  realtimeStatus: AdminRealtimeStatus;
  activeToast: AdminAlert | null;
  soundEnabled: boolean;
  orderEventVersion: number;
  /** Null when one refresh found several changed orders. */
  lastEventOrderCode: string | null;
  refreshAlerts: () => Promise<void>;
  markAsRead: (alertId: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  dismissToast: () => void;
  toggleSound: () => void;
}

const AdminAlertsContext = createContext<AdminAlertsContextValue | null>(null);

export function AdminAlertsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [connection, setConnection] =
    useState<AdminRealtimeStatus>("connecting");
  const [activeToast, setActiveToast] = useState<AdminAlert | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() =>
    getStorageItem(SOUND_STORAGE_KEY, false)
  );
  const [orderEvent, setOrderEvent] = useState<{
    version: number;
    orderCode: string | null;
  }>({ version: 0, orderCode: null });

  const seenAlertIdsRef = useRef<Set<number> | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bumpOrderEvent = useCallback((orderCode: string | null) => {
    setOrderEvent((prev) => ({ version: prev.version + 1, orderCode }));
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActiveToast(null);
  }, []);

  const toggleSound = useCallback(() => {
    const next = !soundEnabledRef.current;
    soundEnabledRef.current = next;
    setSoundEnabled(next);
    setStorageItem(SOUND_STORAGE_KEY, next);
    if (next) playAdminAlertChime();
  }, []);

  // A broadcast signal already bumped the order event, so "signal" skips it here.
  const syncAlerts = useCallback(
    async (source: "load" | "signal" | "poll") => {
      try {
        const data = await adminGetAlerts({ limit: 30 });
        const seen = seenAlertIdsRef.current;
        const unseen = seen
          ? data.alerts.filter((item) => !seen.has(item.id) && !item.isRead)
          : [];
        seenAlertIdsRef.current = new Set([
          ...(seen ?? []),
          ...data.alerts.map((item) => item.id),
        ]);

        setError(null);
        setTelegramConfigured(data.telegramConfigured);
        setUnreadCount(data.unreadCount);
        setAlerts((prev) => mergeIncomingAlerts(prev, data.alerts));

        if (unseen.length === 0) return;
        if (source !== "signal") {
          bumpOrderEvent(unseen.length === 1 ? unseen[0].orderCode : null);
        }
        if (source === "load") return;
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(
          () => setActiveToast(null),
          TOAST_DURATION_MS
        );
        setActiveToast(unseen[0]);
        if (soundEnabledRef.current) playAdminAlertChime();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load order alerts."
        );
      } finally {
        setLoading(false);
      }
    },
    [bumpOrderEvent]
  );

  const refreshAlerts = useCallback(() => syncAlerts("load"), [syncAlerts]);

  const markAsRead = useCallback(async (alertId: number) => {
    try {
      const result = await adminMarkAlertRead(alertId);
      setAlerts((prev) =>
        prev.map((item) => (item.id === alertId ? result.alert : item))
      );
      setUnreadCount(result.unreadCount);
    } catch {
      // The alert stays visibly unread, so the admin can open it again.
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    const result = await adminMarkAllAlertsRead();
    const readAt = new Date().toISOString();
    setAlerts((prev) =>
      prev.map((item) => (item.isRead ? item : { ...item, isRead: true, readAt }))
    );
    setUnreadCount(result.unreadCount);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let client: SupabaseClient | null = null;
    let channel: RealtimeChannel | null = null;

    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    };

    const startPolling = () => {
      setConnection("polling");
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible") void syncAlerts("poll");
      }, POLL_INTERVAL_MS);
    };

    const boot = async () => {
      await syncAlerts("load");
      if (cancelled) return;
      try {
        const cfg = await adminGetRealtimeConfig();
        if (cancelled) return;
        if (
          !cfg.enabled ||
          !cfg.supabaseUrl ||
          !cfg.supabaseKey ||
          !cfg.channelTopic
        ) {
          startPolling();
          return;
        }

        client = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });
        channel = client
          .channel(cfg.channelTopic)
          .on("broadcast", { event: cfg.eventName }, ({ payload }) => {
            const signal = (payload ?? {}) as Partial<AdminBroadcastSignal>;
            if (signal.orderCode) bumpOrderEvent(signal.orderCode);
            if (
              signal.eventType === "order_created" ||
              signal.eventType === "payment_confirmed"
            ) {
              void syncAlerts("signal");
            }
          })
          .subscribe((status) => {
            if (cancelled) return;
            if (status === "SUBSCRIBED") {
              stopPolling();
              setConnection("live");
              // Catch up on alerts sent while the channel was down.
              void syncAlerts("poll");
            } else {
              startPolling();
            }
          });
      } catch {
        if (!cancelled) startPolling();
      }
    };

    void boot();

    return () => {
      cancelled = true;
      stopPolling();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (client && channel) void client.removeChannel(channel);
    };
  }, [syncAlerts, bumpOrderEvent]);

  return (
    <AdminAlertsContext.Provider
      value={{
        alerts,
        unreadCount,
        loading,
        error,
        telegramConfigured,
        realtimeStatus: error ? "error" : connection,
        activeToast,
        soundEnabled,
        orderEventVersion: orderEvent.version,
        lastEventOrderCode: orderEvent.orderCode,
        refreshAlerts,
        markAsRead,
        markAllAsRead,
        dismissToast,
        toggleSound,
      }}
    >
      {children}
    </AdminAlertsContext.Provider>
  );
}

export function useAdminAlerts(): AdminAlertsContextValue {
  const ctx = useContext(AdminAlertsContext);
  if (!ctx) {
    throw new Error("useAdminAlerts must be used inside AdminAlertsProvider.");
  }
  return ctx;
}

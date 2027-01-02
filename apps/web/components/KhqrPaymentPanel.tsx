"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { KhqrPayload, Order } from "@/types";
import { ApiError, confirmDemoKhqr, getOrderByCode, verifyKhqr } from "@/lib/api";
import { toKhr } from "@/lib/cambodiaLocations";
import {
  formatKhqrCountdown,
  getInitialKhqrStatusMessage,
  getRemainingSeconds,
  interpretKhqrVerification,
} from "@/lib/khqrStatus";

interface KhqrPaymentPanelProps {
  order: Order;
  khqr: KhqrPayload;
  receiptToken?: string;
  onPaymentConfirmed: (updatedOrder: Order) => void;
  onOrderExpired?: (updatedOrder?: Order) => void;
}

export default function KhqrPaymentPanel({
  order,
  khqr,
  receiptToken,
  onPaymentConfirmed,
  onOrderExpired,
}: KhqrPaymentPanelProps) {
  const expiresAt = order.payment?.expiresAt ?? null;
  const [statusMessage, setStatusMessage] = useState<string>(() =>
    getInitialKhqrStatusMessage(khqr)
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [autoPollPaused, setAutoPollPaused] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirmingDemo, setIsConfirmingDemo] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    getRemainingSeconds(expiresAt)
  );
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const notifiedExpiredRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const notifyExpired = useCallback(async () => {
    if (notifiedExpiredRef.current) return;
    notifiedExpiredRef.current = true;
    setAutoPollPaused(true);
    setStatusMessage(
      "This KHQR payment window has expired. Please place a new order to generate a fresh QR code."
    );
    try {
      const fresh = await getOrderByCode(order.id, receiptToken);
      if (!mountedRef.current) return;
      onOrderExpired?.(fresh.order);
    } catch {
      if (!mountedRef.current) return;
      onOrderExpired?.();
    }
  }, [order.id, receiptToken, onOrderExpired]);

  useEffect(() => {
    if (!expiresAt) return;

    const tick = () => {
      const secs = getRemainingSeconds(expiresAt);
      if (!mountedRef.current) return;
      setRemainingSeconds(secs);
      if (secs !== null && secs <= 0) {
        void notifyExpired();
      }
    };

    const initialTimer = setTimeout(tick, 0);
    const interval = setInterval(tick, 1000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [expiresAt, notifyExpired]);

  const isExpiredByTimer = remainingSeconds !== null && remainingSeconds <= 0;

  const handleCheckPayment = useCallback(
    async (manual = false) => {
      if (inFlightRef.current || isExpiredByTimer) return;
      inFlightRef.current = true;
      setIsChecking(true);
      if (manual) {
        setErrorMessage(null);
      }

      try {
        const result = await verifyKhqr(order.id, receiptToken);
        if (!mountedRef.current) return;

        const uiState = interpretKhqrVerification(
          result.paid,
          result.verification
        );
        setStatusMessage(uiState.statusMessage);
        setErrorMessage(uiState.errorMessage);
        setAutoPollPaused(uiState.shouldPausePolling);

        if (result.paid) {
          onPaymentConfirmed(result.order);
        } else if (result.verification.status === "EXPIRED") {
          void notifyExpired();
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const message =
          err instanceof ApiError
            ? err.message
            : "Unable to verify payment status right now.";
        setErrorMessage(message);
        if (err instanceof ApiError && err.status === 409) {
          setAutoPollPaused(true);
          void notifyExpired();
        } else if (err instanceof ApiError && err.status === 503) {
          setAutoPollPaused(true);
          setStatusMessage(
            "Payment verification service is temporarily unavailable (503). Automatic checks are paused — click Check Payment Status to retry."
          );
        }
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setIsChecking(false);
        }
      }
    },
    [order.id, receiptToken, onPaymentConfirmed, notifyExpired, isExpiredByTimer]
  );

  useEffect(() => {
    if (khqr.mode !== "live" || autoPollPaused || isExpiredByTimer) return;

    const interval = setInterval(() => {
      void handleCheckPayment(false);
    }, 3000);

    return () => clearInterval(interval);
  }, [khqr.mode, autoPollPaused, isExpiredByTimer, handleCheckPayment]);

  const handleDemoConfirm = async () => {
    setIsConfirmingDemo(true);
    setErrorMessage(null);
    try {
      const result = await confirmDemoKhqr(order.id, receiptToken);
      if (!mountedRef.current) return;
      if (result.confirmed) {
        setStatusMessage("Demo payment confirmed. Opening your receipt...");
        onPaymentConfirmed(result.order);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const message =
        err instanceof ApiError
          ? err.message
          : "Unable to confirm demo payment.";
      setErrorMessage(message);
      if (err instanceof ApiError && err.status === 409) {
        void notifyExpired();
      }
    } finally {
      if (mountedRef.current) {
        setIsConfirmingDemo(false);
      }
    }
  };

  return (
    <div className="mx-auto max-w-md border border-border bg-paper shadow-md overflow-hidden">
      <div className="bg-[#E1232E] px-6 py-4 flex items-center justify-between text-white">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-extrabold tracking-widest uppercase">
            KHQR
          </span>
          <span className="text-[11px] font-mono opacity-90">
            Bakong Payment
          </span>
        </div>
        <span className="text-[10px] font-mono uppercase tracking-wider border border-white/40 px-2 py-0.5">
          {khqr.mode === "live" ? "Live" : "Demo"}
        </span>
      </div>

      <div className="p-6 space-y-5">
        <div className="border-b border-dashed border-border pb-4 flex items-baseline justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
              {khqr.merchant_name}
            </p>
            <p className="text-xs font-mono text-ink mt-0.5">
              Bill Ref: <strong>{order.id}</strong>
            </p>
            {remainingSeconds !== null && (
              <p
                className={`mt-1 text-[11px] font-mono ${
                  remainingSeconds <= 300
                    ? "text-ctrl-red font-semibold"
                    : "text-ink-soft"
                }`}
              >
                {remainingSeconds <= 0
                  ? "Payment window expired"
                  : `Expires in ${formatKhqrCountdown(remainingSeconds)}`}
              </p>
            )}
          </div>
          <div className="text-right font-mono">
            <p className="text-xl font-bold text-ink">
              {khqr.currency === "KHR"
                ? `${Math.round(khqr.amount).toLocaleString("en-US")} ៛`
                : `$${order.total.toFixed(2)}`}
            </p>
            <p className="text-[11px] text-ink-soft">
              {khqr.currency === "KHR"
                ? `≈ $${order.total.toFixed(2)} USD`
                : `≈ ${toKhr(order.total)}`}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center bg-white border border-border p-4">
          <QRCodeSVG
            value={khqr.qr_string}
            size={220}
            level="M"
            includeMargin
          />
          <p className="mt-2 text-[10px] font-mono text-ink-soft break-all text-center">
            Account: {khqr.bakong_account_id}
          </p>
        </div>

        <p
          aria-live="polite"
          className="text-xs font-mono text-ink-soft text-center leading-relaxed"
        >
          {statusMessage}
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="border border-ctrl-red/40 bg-ctrl-red/10 px-3.5 py-2.5 text-xs font-mono text-ctrl-red"
          >
            {errorMessage}
          </div>
        )}

        <div className="space-y-2.5">
          {khqr.mode === "live" && (
            <button
              type="button"
              onClick={() => void handleCheckPayment(true)}
              disabled={isChecking || isExpiredByTimer}
              className="type-label w-full min-h-[44px] border border-ink bg-paper py-3 text-xs uppercase tracking-widest text-ink hover:bg-canvas transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              {isChecking ? "Checking Status..." : "Check Payment Status"}
            </button>
          )}

          {khqr.allowDemoConfirm && (
            <button
              type="button"
              onClick={handleDemoConfirm}
              disabled={isConfirmingDemo || isExpiredByTimer}
              className="type-label w-full min-h-[44px] bg-ink py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors cursor-pointer font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              {isConfirmingDemo
                ? "Confirming Payment..."
                : "Simulate KHQR Payment Completed (Demo Mode)"}
            </button>
          )}

          {khqr.mode === "demo" && (
            <p className="text-[10px] font-mono text-ink-soft text-center leading-relaxed">
              {khqr.allowDemoConfirm
                ? "Set BAKONG_API_TOKEN (or BAKONG_ACCESS_TOKEN) on the API server to enable live Bakong Open API polling."
                : "Configure BAKONG_API_TOKEN (or BAKONG_ACCESS_TOKEN) on the API deployment and redeploy to enable automatic verification."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

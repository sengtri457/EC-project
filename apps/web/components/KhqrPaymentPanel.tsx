"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { KhqrPayload, Order } from "@/types";
import { ApiError, confirmDemoKhqr, verifyKhqr } from "@/lib/api";
import { toKhr } from "@/lib/cambodiaLocations";

interface KhqrPaymentPanelProps {
  order: Order;
  khqr: KhqrPayload;
  receiptToken?: string;
  onPaymentConfirmed: (updatedOrder: Order) => void;
}

export default function KhqrPaymentPanel({
  order,
  khqr,
  receiptToken,
  onPaymentConfirmed,
}: KhqrPaymentPanelProps) {
  const [statusMessage, setStatusMessage] = useState<string>(
    khqr.mode === "live"
      ? "Waiting for Bakong payment confirmation..."
      : "Scan with any Bakong-enabled banking app, or simulate payment in demo mode."
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirmingDemo, setIsConfirmingDemo] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleCheckPayment = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsChecking(true);
    setErrorMessage(null);

    try {
      const result = await verifyKhqr(order.id, receiptToken);
      if (!mountedRef.current) return;

      if (result.paid) {
        setStatusMessage("Payment confirmed. Opening your receipt...");
        onPaymentConfirmed(result.order);
      } else if (!result.verification.configured) {
        setStatusMessage(
          "Live Bakong API token is not configured. Use Demo Mode below to complete this test order."
        );
      } else {
        setStatusMessage(
          `Current payment status: ${result.verification.status}. Still awaiting transfer.`
        );
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const message =
        err instanceof ApiError
          ? err.message
          : "Unable to verify payment status right now.";
      setErrorMessage(message);
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setIsChecking(false);
      }
    }
  }, [order.id, receiptToken, onPaymentConfirmed]);

  useEffect(() => {
    if (khqr.mode !== "live") return;

    const interval = setInterval(() => {
      void handleCheckPayment();
    }, 3000);

    return () => clearInterval(interval);
  }, [khqr.mode, handleCheckPayment]);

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
          </div>
          <div className="text-right font-mono">
            <p className="text-xl font-bold text-ink">
              ${order.total.toFixed(2)}
            </p>
            <p className="text-[11px] text-ink-soft">
              ≈ {toKhr(order.total)}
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

        <p className="text-xs font-mono text-ink-soft text-center leading-relaxed">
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
              onClick={handleCheckPayment}
              disabled={isChecking}
              className="type-label w-full border border-ink bg-paper py-3 text-xs uppercase tracking-widest text-ink hover:bg-canvas transition-colors cursor-pointer disabled:opacity-50"
            >
              {isChecking ? "Checking Status..." : "Check Payment Status"}
            </button>
          )}

          {khqr.allowDemoConfirm && (
            <button
              type="button"
              onClick={handleDemoConfirm}
              disabled={isConfirmingDemo}
              className="type-label w-full bg-ink py-3 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-colors cursor-pointer font-semibold disabled:opacity-50"
            >
              {isConfirmingDemo
                ? "Confirming Payment..."
                : "Simulate KHQR Payment Completed (Demo Mode)"}
            </button>
          )}

          {khqr.mode === "demo" && (
            <p className="text-[10px] font-mono text-ink-soft text-center leading-relaxed">
              Set <code className="text-ink">BAKONG_API_TOKEN</code> in{" "}
              <code className="text-ink">apps/api/.env</code> to enable live
              Bakong Open API polling.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

import type { KhqrPayload, KhqrVerification } from "@/types";

export interface KhqrVerificationUiState {
  statusMessage: string;
  errorMessage: string | null;
  shouldPausePolling: boolean;
}

const FATAL_BAKONG_ERROR_PATTERN =
  /\b(401|403|unauthorized|expired|cambodia ip|blocked|restricted|store configuration)\b/i;

const SERVICE_UNAVAILABLE_PATTERN =
  /\b(503|service\s+(?:is\s+)?(?:currently\s+)?unavailable|service maintenance|undergoing maintenance)\b/i;

export function getInitialKhqrStatusMessage(
  khqr: Pick<KhqrPayload, "mode" | "allowDemoConfirm">
): string {
  if (khqr.mode === "live") {
    return "Waiting for Bakong payment confirmation...";
  }
  if (khqr.allowDemoConfirm) {
    return "Scan with any Bakong-enabled banking app, or simulate payment in demo mode.";
  }
  return "Scan with any Bakong-enabled banking app. Automatic Bakong verification is not configured on the API server.";
}

export function interpretKhqrVerification(
  paid: boolean,
  verification: KhqrVerification
): KhqrVerificationUiState {
  if (paid) {
    return {
      statusMessage: "Payment confirmed. Opening your receipt...",
      errorMessage: null,
      shouldPausePolling: true,
    };
  }

  if (!verification.configured) {
    return {
      statusMessage:
        "Live Bakong API token is not configured on the server. Automatic verification is unavailable.",
      errorMessage: verification.message || null,
      shouldPausePolling: true,
    };
  }

  if (verification.status === "ERROR" || verification.error) {
    const detail =
      verification.error?.trim() ||
      "Unable to verify payment status with Bakong right now.";
    const isFatal =
      verification.httpStatus === 401 ||
      verification.httpStatus === 403 ||
      verification.errorCode === 6 ||
      FATAL_BAKONG_ERROR_PATTERN.test(detail);
    if (isFatal) {
      return {
        statusMessage:
          "Automatic Bakong verification paused due to an API configuration or access error. Click Check Payment Status to retry.",
        errorMessage: detail,
        shouldPausePolling: true,
      };
    }
    const isServiceUnavailable =
      verification.httpStatus === 503 ||
      verification.errorCode === 20 ||
      SERVICE_UNAVAILABLE_PATTERN.test(detail);
    if (isServiceUnavailable) {
      return {
        statusMessage:
          "Bakong payment verification is temporarily unavailable (503). Automatic checks are paused — click Check Payment Status to retry.",
        errorMessage: detail,
        shouldPausePolling: true,
      };
    }
    return {
      statusMessage:
        "Could not reach Bakong to verify payment. Click Check Payment Status to retry.",
      errorMessage: detail,
      shouldPausePolling: false,
    };
  }

  if (verification.status === "SCANNED") {
    return {
      statusMessage: "QR code scanned. Waiting for transfer completion...",
      errorMessage: null,
      shouldPausePolling: false,
    };
  }

  if (verification.status === "EXPIRED") {
    return {
      statusMessage:
        "This KHQR code has expired. Please place a new order to generate a fresh QR code.",
      errorMessage: "KHQR payment session expired.",
      shouldPausePolling: true,
    };
  }

  return {
    statusMessage: `Current payment status: ${verification.status}. Still awaiting transfer.`,
    errorMessage: null,
    shouldPausePolling: false,
  };
}

export function getRemainingSeconds(
  expiresAt?: string | null,
  nowMs: number = Date.now()
): number | null {
  if (!expiresAt) return null;
  const targetMs = Date.parse(expiresAt);
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
}

export function formatKhqrCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

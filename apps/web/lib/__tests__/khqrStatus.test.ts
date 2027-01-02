import { describe, expect, it } from "vitest";
import {
  formatKhqrCountdown,
  getInitialKhqrStatusMessage,
  getRemainingSeconds,
  interpretKhqrVerification,
} from "../khqrStatus";

describe("getInitialKhqrStatusMessage", () => {
  it("returns live waiting copy in live mode", () => {
    expect(
      getInitialKhqrStatusMessage({ mode: "live", allowDemoConfirm: false })
    ).toBe("Waiting for Bakong payment confirmation...");
  });

  it("returns simulation copy when demo confirmation is enabled", () => {
    expect(
      getInitialKhqrStatusMessage({ mode: "demo", allowDemoConfirm: true })
    ).toBe(
      "Scan with any Bakong-enabled banking app, or simulate payment in demo mode."
    );
  });

  it("returns unconfigured API copy when demo mode has demo confirm disabled", () => {
    expect(
      getInitialKhqrStatusMessage({ mode: "demo", allowDemoConfirm: false })
    ).toBe(
      "Scan with any Bakong-enabled banking app. Automatic Bakong verification is not configured on the API server."
    );
  });
});

describe("interpretKhqrVerification", () => {
  it("pauses polling and confirms receipt when paid", () => {
    expect(
      interpretKhqrVerification(true, {
        configured: true,
        paid: true,
        status: "PAID",
      })
    ).toEqual({
      statusMessage: "Payment confirmed. Opening your receipt...",
      errorMessage: null,
      shouldPausePolling: true,
    });
  });

  it("pauses polling when server token is unconfigured", () => {
    expect(
      interpretKhqrVerification(false, {
        configured: false,
        paid: false,
        status: "UNPAID",
        message: "Bakong API token not configured.",
      })
    ).toEqual({
      statusMessage:
        "Live Bakong API token is not configured on the server. Automatic verification is unavailable.",
      errorMessage: "Bakong API token not configured.",
      shouldPausePolling: true,
    });
  });

  it("keeps polling on UNPAID and SCANNED statuses", () => {
    expect(
      interpretKhqrVerification(false, {
        configured: true,
        paid: false,
        status: "UNPAID",
      })
    ).toEqual({
      statusMessage: "Current payment status: UNPAID. Still awaiting transfer.",
      errorMessage: null,
      shouldPausePolling: false,
    });

    expect(
      interpretKhqrVerification(false, {
        configured: true,
        paid: false,
        status: "SCANNED",
      })
    ).toEqual({
      statusMessage: "QR code scanned. Waiting for transfer completion...",
      errorMessage: null,
      shouldPausePolling: false,
    });
  });

  it("pauses polling with an error on EXPIRED status", () => {
    expect(
      interpretKhqrVerification(false, {
        configured: true,
        paid: false,
        status: "EXPIRED",
      })
    ).toEqual({
      statusMessage:
        "This KHQR code has expired. Please place a new order to generate a fresh QR code.",
      errorMessage: "KHQR payment session expired.",
      shouldPausePolling: true,
    });
  });

  it("pauses polling on fatal 401 and 403 configuration/access errors", () => {
    const expiredToken = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      error:
        "Your Developer Token is either incorrect or expired. Please renew it through Bakong Developer.",
    });
    expect(expiredToken.shouldPausePolling).toBe(true);
    expect(expiredToken.errorMessage).toContain("expired");
    expect(expiredToken.statusMessage).toContain("paused");

    const geoBlocked = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      error:
        "Bakong API only accepts requests from Cambodia IP addresses. Your IP may be blocked or restricted.",
    });
    expect(geoBlocked.shouldPausePolling).toBe(true);
    expect(geoBlocked.errorMessage).toContain("Cambodia IP");
  });

  it("pauses polling on structured 401/errorCode 6 even without keyword text", () => {
    const byHttpStatus = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      httpStatus: 401,
      error: "Request rejected by gateway.",
    });
    expect(byHttpStatus.shouldPausePolling).toBe(true);
    expect(byHttpStatus.statusMessage).toContain("paused");
    expect(byHttpStatus.errorMessage).toBe("Request rejected by gateway.");

    const byErrorCode = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      errorCode: 6,
      error: "Token verification failed.",
    });
    expect(byErrorCode.shouldPausePolling).toBe(true);
    expect(byErrorCode.statusMessage).toContain("paused");
    expect(byErrorCode.errorMessage).toBe("Token verification failed.");
  });

  it("pauses polling on Bakong 503 service unavailable and maintenance errors", () => {
    const unavailable = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      httpStatus: 503,
      errorCode: 20,
      error:
        "Bakong service unavailable (HTTP 503): Service is currently unavailable. Please try again later.",
    });
    expect(unavailable).toEqual({
      statusMessage:
        "Bakong payment verification is temporarily unavailable (503). Automatic checks are paused — click Check Payment Status to retry.",
      errorMessage:
        "Bakong service unavailable (HTTP 503): Service is currently unavailable. Please try again later.",
      shouldPausePolling: true,
    });

    const maintenance = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      error: "Service maintenance: Service is currently undergoing maintenance.",
    });
    expect(maintenance).toEqual({
      statusMessage:
        "Bakong payment verification is temporarily unavailable (503). Automatic checks are paused — click Check Payment Status to retry.",
      errorMessage:
        "Service maintenance: Service is currently undergoing maintenance.",
      shouldPausePolling: true,
    });
  });

  it("keeps polling on transient errors and provides fallback message when error detail is missing", () => {
    const timeout = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
      error: "Bakong API took too long to respond.",
    });
    expect(timeout).toEqual({
      statusMessage:
        "Could not reach Bakong to verify payment. Click Check Payment Status to retry.",
      errorMessage: "Bakong API took too long to respond.",
      shouldPausePolling: false,
    });

    const missingDetail = interpretKhqrVerification(false, {
      configured: true,
      paid: false,
      status: "ERROR",
    });
    expect(missingDetail).toEqual({
      statusMessage:
        "Could not reach Bakong to verify payment. Click Check Payment Status to retry.",
      errorMessage: "Unable to verify payment status with Bakong right now.",
      shouldPausePolling: false,
    });
  });
});

describe("KHQR countdown helpers", () => {
  it("computes remaining seconds and handles invalid or past expiry timestamps", () => {
    const now = Date.parse("2026-12-31T10:00:00Z");
    expect(getRemainingSeconds("2026-12-31T10:30:00Z", now)).toBe(1800);
    expect(getRemainingSeconds("2026-12-31T09:59:00Z", now)).toBe(0);
    expect(getRemainingSeconds(null, now)).toBeNull();
    expect(getRemainingSeconds("not-a-date", now)).toBeNull();
  });

  it("formats countdown as zero-padded MM:SS", () => {
    expect(formatKhqrCountdown(1800)).toBe("30:00");
    expect(formatKhqrCountdown(65)).toBe("01:05");
    expect(formatKhqrCountdown(0)).toBe("00:00");
    expect(formatKhqrCountdown(-10)).toBe("00:00");
  });
});

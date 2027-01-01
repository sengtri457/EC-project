import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  getNewPasswordError,
  getSafeRedirectPath,
  isValidEmail,
} from "../validation";

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

describe("customer auth flow wiring", () => {
  it("hydrates AuthContext from backend /api/auth helpers instead of mock localStorage auth", () => {
    const ctx = readWeb("context/AuthContext.tsx");
    expect(ctx).toContain("customerMe");
    expect(ctx).toContain("customerLogin");
    expect(ctx).toContain("customerRegister");
    expect(ctx).not.toContain("setStorageItem(AUTH_USER_KEY");
  });

  it("wires /login to real registration with phone and links to /orders/track", () => {
    const login = readWeb("app/login/page.tsx");
    expect(login).toContain('href="/orders/track"');
    expect(login).toContain("register");
    expect(login).toContain("phone");
    expect(login).not.toContain("Local Demo Checkout Profiles");
  });

  it("provides /account dashboard with order history, invoices, and profile controls", () => {
    const account = readWeb("app/account/page.tsx");
    expect(account).toContain("customerGetOrders");
    expect(account).toContain("downloadInvoice");
    expect(account).toContain("updateProfile");
    expect(account).toContain("customerChangePassword");

    expect(readWeb("components/Header.tsx")).toContain('href="/account"');
    expect(readWeb("components/Footer.tsx")).toContain('href="/account"');
  });

  it("only follows same-site redirect paths after sign in", () => {
    for (const unsafe of [
      null,
      "//evil.com",
      "https://evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      "/.//evil.com",
      "javascript:alert(1)",
    ]) {
      expect(getSafeRedirectPath(unsafe)).toBe("/account");
    }
    expect(getSafeRedirectPath("/checkout?step=2")).toBe("/checkout?step=2");
  });

  it("requires a strict email and a non-blank password of 8+ characters", () => {
    expect(isValidEmail("@")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("name@example.com")).toBe(true);
    expect(getNewPasswordError("short")).not.toBeNull();
    expect(getNewPasswordError("        ")).not.toBeNull();
    expect(getNewPasswordError("Password123!")).toBeNull();
  });

  it("never clears a saved address from the save action", () => {
    const account = readWeb("app/account/page.tsx");
    expect(account).not.toContain("hasAddressInput");
    expect(account).toContain("Clear Saved Address");
  });
});

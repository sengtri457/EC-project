"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") || "/account";
  const redirectUrl = rawRedirect.startsWith("/") ? rawRedirect : "/account";

  const { user, isLoaded, login, register, logout } = useAuth();
  const [isSignUp, setIsSignUp] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please provide a valid email address.");
      return;
    }

    if (isSignUp) {
      if (name.trim().length < 2) {
        setError("Please enter your full name (at least 2 characters).");
        return;
      }
      const phoneDigits = phone.replace(/\D/g, "");
      if (phoneDigits.length < 8 || phoneDigits.length > 15) {
        setError("Please enter a valid phone number (8 to 15 digits).");
        return;
      }
    }

    if (!password || (isSignUp && password.length < 8)) {
      setError(
        isSignUp
          ? "Password must be at least 8 characters."
          : "Please enter your password."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (isSignUp) {
        await register({
          name: name.trim(),
          email: cleanEmail,
          phone: phone.trim(),
          password,
        });
      } else {
        await login(cleanEmail, password);
      }
      router.push(redirectUrl);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to authenticate. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isLoaded) {
    return (
      <div
        className="mx-auto max-w-md px-4 py-16"
        role="status"
        aria-label="Checking session"
      >
        <div className="h-64 w-full animate-pulse border border-border bg-surface" />
      </div>
    );
  }

  if (user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="border border-border bg-paper p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-ink font-mono text-sm font-semibold text-paper">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <span className="type-label text-[10px] uppercase tracking-widest text-ink-soft">
            Signed In
          </span>
          <h1 className="type-display mt-2 text-2xl font-bold text-ink">
            {user.name}
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-soft">{user.email}</p>
          {user.phone && (
            <p className="mt-0.5 font-mono text-xs text-ink-soft">
              Tel: {user.phone}
            </p>
          )}

          <div className="mt-8 flex flex-col gap-3">
            <Link
              href="/account"
              className="type-label inline-flex min-h-[44px] items-center justify-center bg-ink py-3 text-xs uppercase tracking-widest text-paper transition-colors hover:bg-ink-soft"
            >
              Open My Account &amp; Orders
            </Link>
            <Link
              href={redirectUrl === "/account" ? "/catalog" : redirectUrl}
              className="type-label inline-flex min-h-[44px] items-center justify-center border border-border-strong bg-canvas py-3 text-xs uppercase tracking-widest text-ink transition-colors hover:border-ink"
            >
              {redirectUrl.includes("checkout")
                ? "Continue to Checkout"
                : "Browse Catalog"}
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="type-label inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-border py-2.5 text-xs uppercase tracking-widest text-ink transition-colors hover:border-ctrl-red hover:text-ctrl-red"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <div className="mb-8 text-center">
        <span className="type-label text-xs uppercase tracking-widest text-ink-soft">
          Customer Account
        </span>
        <h1 className="type-display mt-2 text-3xl text-ink sm:text-4xl">
          {isSignUp ? "Create Account" : "Sign In"}
        </h1>
        <p className="mt-2 font-mono text-xs leading-relaxed text-ink-soft">
          Access your order history, download invoices, resume KHQR payments,
          and save your delivery address for faster checkout.
        </p>
      </div>

      <div className="border border-border bg-paper p-6 shadow-sm sm:p-8">
        <div
          role="tablist"
          aria-label="Account access mode"
          className="mb-6 grid grid-cols-2 border-b border-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            onClick={() => {
              setIsSignUp(false);
              setError(null);
            }}
            className={`min-h-[44px] cursor-pointer border-b-2 pb-2 font-mono text-xs uppercase tracking-wider transition-colors ${
              !isSignUp
                ? "border-ink font-semibold text-ink"
                : "border-transparent text-ink-soft hover:text-ink"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignUp}
            onClick={() => {
              setIsSignUp(true);
              setError(null);
            }}
            className={`min-h-[44px] cursor-pointer border-b-2 pb-2 font-mono text-xs uppercase tracking-wider transition-colors ${
              isSignUp
                ? "border-ink font-semibold text-ink"
                : "border-transparent text-ink-soft hover:text-ink"
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 border border-ctrl-red/40 bg-ctrl-red/10 p-3 font-mono text-xs text-ctrl-red"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {isSignUp && (
            <>
              <div>
                <label
                  htmlFor="auth-name"
                  className="type-label mb-1.5 block text-xs uppercase tracking-wider text-ink"
                >
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sophea Chan"
                  className="min-h-[44px] w-full border border-border bg-canvas px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-soft/50 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-phone"
                  className="type-label mb-1.5 block text-xs uppercase tracking-wider text-ink"
                >
                  Phone Number
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 012 345 678"
                  className="min-h-[44px] w-full border border-border bg-canvas px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-soft/50 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
                />
                <p className="mt-1 font-mono text-[11px] text-ink-soft">
                  If you checked out as a guest before with this email and
                  phone, your past orders will appear in your account.
                </p>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="type-label mb-1.5 block text-xs uppercase tracking-wider text-ink"
            >
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. sophea@example.com"
              className="min-h-[44px] w-full border border-border bg-canvas px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-soft/50 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="auth-password"
                className="type-label text-xs uppercase tracking-wider text-ink"
              >
                Password
              </label>
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="cursor-pointer font-mono text-[11px] text-ink-soft underline hover:text-ink"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSignUp ? "At least 8 characters" : "Enter password"}
              className="min-h-[44px] w-full border border-border bg-canvas px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-soft/50 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="type-label mt-2 min-h-[44px] w-full cursor-pointer bg-ink py-3 text-xs uppercase tracking-widest text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? "Please wait..."
              : isSignUp
                ? "Create Account"
                : "Sign In"}
          </button>
        </form>

        <div className="mt-6 space-y-3 border-t border-border pt-5 text-center font-mono text-xs">
          <div>
            <Link
              href="/orders/track"
              className="text-ink underline underline-offset-4 hover:text-ctrl-red"
            >
              Track a Guest Order Without Signing In
            </Link>
          </div>
          <div>
            <Link
              href={redirectUrl === "/account" ? "/catalog" : redirectUrl}
              className="text-ink-soft underline underline-offset-4 hover:text-ink"
            >
              {redirectUrl.includes("checkout")
                ? "Continue as Guest to Checkout"
                : "Back to Catalog"}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[50vh] max-w-md items-center justify-center">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-soft">
            Loading...
          </p>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

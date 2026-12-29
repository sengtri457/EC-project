"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, adminLogin, adminMe } from "@/lib/api";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminMe()
      .then((admin) => {
        if (!cancelled && admin) {
          router.replace("/admin/products");
        }
      })
      .catch(() => {
        // Keep the login form usable if session check fails transiently.
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Enter both your admin email and password.");
      return;
    }

    setSubmitting(true);
    try {
      await adminLogin(email.trim(), password);
      router.replace("/admin/products");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to sign in. Please try again.");
      }
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-md px-4 py-16 sm:py-24">
      <div className="border-2 border-ink bg-paper p-7 sm:p-9 shadow-sm">
        <div className="border-b border-border pb-5">
          <p className="type-label text-[11px] tracking-widest text-terracotta">
            ClothesDev Operations
          </p>
          <h1 className="type-display mt-2 text-3xl text-ink">Admin Sign In</h1>
          <p className="mt-2 text-xs text-ink-soft leading-relaxed">
            Sign in with your administrator credentials to manage catalog
            inventory and review customer orders.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          {error && (
            <div
              role="alert"
              className="border border-error/40 bg-error/5 px-3.5 py-2.5 text-xs font-mono text-error"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="admin-email"
              className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
            >
              Email Address
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@clothes-shop.com"
              className="w-full h-11 border border-border-strong bg-canvas px-3 text-sm font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full h-11 border border-border-strong bg-canvas px-3 text-sm font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="type-label w-full h-12 bg-ink text-paper text-xs tracking-widest hover:bg-terracotta transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Signing In..." : "Sign In to Admin Portal"}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-border text-center">
          <Link
            href="/"
            className="text-xs font-mono text-ink-soft hover:text-ink underline underline-offset-4 transition-colors"
          >
            ← Back to Storefront
          </Link>
        </div>
      </div>
    </section>
  );
}

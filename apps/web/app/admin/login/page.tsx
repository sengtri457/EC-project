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
          router.replace("/admin/dashboard");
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
      router.replace("/admin/dashboard");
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
    <section className="flex min-h-screen items-center justify-center bg-[#F8F9FA] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200/90 bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-[#0E0E12] p-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logoDevs.png"
              alt="ClothesDev"
              width={40}
              height={40}
              className="h-full w-full object-contain brightness-0 invert"
            />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#944434]">
            ClothesDev Operations
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-900">
            Admin Portal
          </h1>
          <p className="mt-1.5 text-xs text-neutral-600">
            Sign in with your administrator credentials to manage products and orders.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="admin-email"
              className="mb-1.5 block text-xs font-semibold text-neutral-700"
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
              className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 block text-xs font-semibold text-neutral-700"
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
              className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-[#0E0E12] focus:outline-none focus:ring-2 focus:ring-[#0E0E12]/10"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-11 w-full rounded-xl bg-[#0E0E12] text-xs font-semibold text-white transition-colors hover:bg-[#944434] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Signing In..." : "Sign In"}
          </button>
        </form>

        <div className="mt-6 border-t border-neutral-100 pt-5 text-center">
          <Link
            href="/"
            className="text-xs font-medium text-neutral-600 underline underline-offset-4 transition-colors hover:text-neutral-900"
          >
            Back to Storefront
          </Link>
        </div>
      </div>
    </section>
  );
}

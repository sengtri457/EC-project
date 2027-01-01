"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import AdminAlertsPanel from "@/components/admin/AdminAlertsPanel";
import AdminAlertToast from "@/components/admin/AdminAlertToast";
import { AdminAlertsProvider } from "@/context/AdminAlertsContext";
import { adminLogout, adminMe } from "@/lib/api";
import type { AdminUser } from "@/types";

interface AdminGuardProps {
  children: React.ReactNode;
}

export default function AdminGuard({ children }: AdminGuardProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/admin/login";

  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [status, setStatus] = useState<"checking" | "authed" | "unauthed" | "error">(
    "checking"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const verifySession = useCallback(async () => {
    setStatus("checking");
    setErrorMessage(null);
    try {
      const currentAdmin = await adminMe();
      if (!currentAdmin) {
        setAdmin(null);
        setStatus("unauthed");
        router.replace("/admin/login");
        return;
      }
      setAdmin(currentAdmin);
      setStatus("authed");
    } catch (err) {
      setAdmin(null);
      setErrorMessage(
        err instanceof Error ? err.message : "Could not verify admin session."
      );
      setStatus("error");
    }
  }, [router]);

  useEffect(() => {
    if (isLoginRoute) {
      return;
    }

    let cancelled = false;
    adminMe()
      .then((currentAdmin) => {
        if (cancelled) return;
        if (!currentAdmin) {
          setAdmin(null);
          setStatus("unauthed");
          router.replace("/admin/login");
          return;
        }
        setAdmin(currentAdmin);
        setStatus("authed");
      })
      .catch((err) => {
        if (cancelled) return;
        setAdmin(null);
        setErrorMessage(
          err instanceof Error ? err.message : "Could not verify admin session."
        );
        setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [isLoginRoute, router]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await adminLogout();
    } catch {
      // Proceed to login even if the server session has already expired.
    } finally {
      setAdmin(null);
      setStatus("unauthed");
      setIsLoggingOut(false);
      router.replace("/admin/login");
    }
  };

  if (isLoginRoute) {
    return <div className="min-h-[calc(100vh-8rem)] bg-canvas">{children}</div>;
  }

  if (status === "checking" || status === "unauthed") {
    return (
      <div className="min-h-[60vh] bg-canvas flex items-center justify-center px-4 py-20">
        <div className="border border-border bg-paper px-8 py-10 text-center max-w-md w-full">
          <p className="type-label text-xs tracking-widest text-ink-soft">
            Admin Portal
          </p>
          <p className="mt-3 text-sm font-mono text-ink">
            {status === "unauthed"
              ? "Redirecting to admin sign in..."
              : "Verifying admin session..."}
          </p>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-[60vh] bg-canvas flex items-center justify-center px-4 py-20">
        <div className="border border-error/40 bg-paper px-8 py-10 text-center max-w-md w-full">
          <p className="type-label text-xs tracking-widest text-error">
            Session Check Failed
          </p>
          <p className="mt-3 text-sm text-ink-soft">{errorMessage}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={verifySession}
              className="type-label px-5 py-2.5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors cursor-pointer"
            >
              Retry
            </button>
            <Link
              href="/admin/login"
              className="type-label px-5 py-2.5 border border-border-strong text-ink text-xs tracking-wider hover:border-ink transition-colors"
            >
              Go to Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isProductsActive = pathname.startsWith("/admin/products");
  const isOrdersActive = pathname.startsWith("/admin/orders");

  return (
    <AdminAlertsProvider>
      <div className="min-h-[calc(100vh-8rem)] bg-canvas">
        <div className="relative bg-ink text-paper border-b border-paper/10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:gap-x-6 md:h-16 md:flex-nowrap md:py-0">
            <Link
              href="/admin/products"
              className="flex items-center gap-2 shrink-0 hover:opacity-90 transition-opacity"
            >
              <span className="type-display text-sm sm:text-base tracking-wider text-paper">
                CLOTHESDEV
              </span>
              <span className="hidden sm:inline rounded-xs bg-terracotta px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-widest text-paper">
                Admin
              </span>
            </Link>

            <nav
              aria-label="Admin Navigation"
              className="order-last flex w-full items-center gap-2 text-xs font-mono md:order-none md:mr-auto md:w-auto"
            >
              <Link
                href="/admin/products"
                className={`inline-flex min-h-11 items-center px-3 uppercase tracking-wider transition-colors whitespace-nowrap ${
                  isProductsActive
                    ? "bg-paper text-ink font-semibold"
                    : "text-paper/75 hover:text-paper hover:bg-paper/10"
                }`}
              >
                Products
              </Link>
              <Link
                href="/admin/orders"
                className={`inline-flex min-h-11 items-center px-3 uppercase tracking-wider transition-colors whitespace-nowrap ${
                  isOrdersActive
                    ? "bg-paper text-ink font-semibold"
                    : "text-paper/75 hover:text-paper hover:bg-paper/10"
                }`}
              >
                Orders
              </Link>
            </nav>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <AdminAlertsPanel />
              <Link
                href="/"
                className="hidden lg:inline-block text-[11px] font-mono uppercase tracking-wider text-paper/70 hover:text-paper transition-colors whitespace-nowrap"
              >
                View Storefront
              </Link>
              {admin && (
                <span
                  className="hidden lg:inline-block text-[11px] font-mono text-paper/60 max-w-[180px] truncate"
                  title={admin.email}
                >
                  {admin.email}
                </span>
              )}
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="type-label min-h-11 px-3 border border-paper/30 text-[11px] tracking-wider text-paper hover:bg-paper hover:text-ink transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {isLoggingOut ? "Signing Out..." : "Sign Out"}
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          {children}
        </div>
      </div>
      <AdminAlertToast />
    </AdminAlertsProvider>
  );
}

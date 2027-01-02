"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import AdminAlertsPanel from "@/components/admin/AdminAlertsPanel";
import AdminAlertToast from "@/components/admin/AdminAlertToast";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminTopbar from "@/components/admin/AdminTopbar";
import { AdminAlertsProvider } from "@/context/AdminAlertsContext";
import { adminLogout, adminMe } from "@/lib/api";
import { getStorageItem, setStorageItem } from "@/lib/storage";
import type { AdminUser } from "@/types";

const SIDEBAR_COLLAPSED_KEY = "clothesdev_admin_sidebar_collapsed";
const SIDEBAR_EVENT = "clothesdev:admin-sidebar-change";

function subscribeSidebar(onStoreChange: () => void): () => void {
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SIDEBAR_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SIDEBAR_EVENT, handler);
  };
}

function getSidebarSnapshot(): boolean {
  return getStorageItem(SIDEBAR_COLLAPSED_KEY, false);
}

function getSidebarServerSnapshot(): boolean {
  return false;
}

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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    getSidebarServerSnapshot
  );

  const handleToggleCollapse = useCallback(() => {
    const next = !getStorageItem(SIDEBAR_COLLAPSED_KEY, false);
    setStorageItem(SIDEBAR_COLLAPSED_KEY, next);
    window.dispatchEvent(new Event(SIDEBAR_EVENT));
  }, []);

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
    return (
      <main className="min-h-screen bg-[#F8F9FA] text-neutral-900">
        {children}
      </main>
    );
  }

  if (status === "checking" || status === "unauthed") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8F9FA] px-4 py-20 text-neutral-900">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200/80 bg-white px-8 py-10 text-center shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-widest text-neutral-500">
            Admin Portal
          </p>
          <p className="mt-3 text-sm font-medium text-neutral-800">
            {status === "unauthed"
              ? "Redirecting to admin sign in..."
              : "Verifying admin session..."}
          </p>
        </div>
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8F9FA] px-4 py-20 text-neutral-900">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-red-200 bg-white px-8 py-10 text-center shadow-xs"
        >
          <p className="text-[11px] font-bold uppercase tracking-widest text-red-700">
            Session Check Failed
          </p>
          <p className="mt-3 text-sm text-neutral-600">{errorMessage}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={verifySession}
              className="min-h-11 rounded-xl bg-[#0E0E12] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#944434] cursor-pointer"
            >
              Retry
            </button>
            <Link
              href="/admin/login"
              className="inline-flex min-h-11 items-center rounded-xl border border-neutral-300 bg-white px-5 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50"
            >
              Go to Login
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <AdminAlertsProvider>
      <div className="min-h-screen bg-[#F8F9FA] text-neutral-900">
        <AdminSidebar
          admin={admin}
          isOpen={sidebarOpen}
          isCollapsed={sidebarCollapsed}
          onClose={() => setSidebarOpen(false)}
          onToggleCollapse={handleToggleCollapse}
        />

        <div
          className={`flex min-h-screen min-w-0 flex-col transition-all duration-200 ${
            sidebarCollapsed ? "lg:pl-20" : "lg:pl-64"
          }`}
        >
          <AdminTopbar
            onOpenSidebar={() => setSidebarOpen(true)}
            onLogout={handleLogout}
            isLoggingOut={isLoggingOut}
            alertsSlot={<AdminAlertsPanel />}
          />

          <main className="mx-auto w-full max-w-[1440px] flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
            {children}
          </main>
        </div>
      </div>
      <AdminAlertToast />
    </AdminAlertsProvider>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function getBreadcrumb(pathname: string): { section: string; detail?: string } {
  if (pathname.startsWith("/admin/dashboard")) {
    return { section: "Dashboard" };
  }
  if (pathname === "/admin/products/new") {
    return { section: "Products", detail: "New" };
  }
  const editMatch = pathname.match(/^\/admin\/products\/([^/]+)\/edit$/);
  if (editMatch) {
    return { section: "Products", detail: `Edit #${editMatch[1]}` };
  }
  if (pathname.startsWith("/admin/products")) {
    return { section: "Products" };
  }
  const orderMatch = pathname.match(/^\/admin\/orders\/([^/]+)$/);
  if (orderMatch) {
    return { section: "Orders", detail: decodeURIComponent(orderMatch[1]) };
  }
  if (pathname.startsWith("/admin/orders")) {
    return { section: "Orders" };
  }
  return { section: "Portal" };
}

interface AdminTopbarProps {
  onOpenSidebar: () => void;
  onLogout: () => void;
  isLoggingOut: boolean;
  alertsSlot: React.ReactNode;
}

export default function AdminTopbar({
  onOpenSidebar,
  onLogout,
  isLoggingOut,
  alertsSlot,
}: AdminTopbarProps) {
  const pathname = usePathname() || "";
  const crumb = getBreadcrumb(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-20 items-center justify-between gap-3 border-b border-neutral-200/80 bg-white px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open navigation menu"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-neutral-200 text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] lg:hidden cursor-pointer"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-xs sm:text-sm">
            <li className="hidden text-neutral-500 sm:inline">Admin</li>
            <li className="hidden text-neutral-400 sm:inline" aria-hidden="true">/</li>
            <li className={`truncate ${crumb.detail ? "text-neutral-600" : "font-semibold text-neutral-900"}`}>
              {crumb.section}
            </li>
            {crumb.detail && (
              <>
                <li className="text-neutral-400" aria-hidden="true">/</li>
                <li className="truncate font-mono text-xs font-semibold text-neutral-900 sm:text-sm">
                  {crumb.detail}
                </li>
              </>
            )}
          </ol>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {alertsSlot}

        <Link
          href="/admin/products/new"
          className="hidden min-h-11 items-center gap-1.5 rounded-xl bg-[#0E0E12] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#944434] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] sm:inline-flex whitespace-nowrap"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          <span>Add Product</span>
        </Link>

        <button
          type="button"
          onClick={onLogout}
          disabled={isLoggingOut}
          className="inline-flex min-h-11 items-center rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          {isLoggingOut ? "Signing Out..." : "Sign Out"}
        </button>
      </div>
    </header>
  );
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AdminUser } from "@/types";

type NavIcon = "dashboard" | "products" | "add" | "orders" | "storefront";

interface NavItem {
  label: string;
  href: string;
  icon: NavIcon;
  exact?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/admin/dashboard", icon: "dashboard", exact: true },
    ],
  },
  {
    title: "Catalog",
    items: [
      { label: "Products", href: "/admin/products", icon: "products", exact: true },
      { label: "Add Product", href: "/admin/products/new", icon: "add", exact: true },
    ],
  },
  {
    title: "Fulfillment",
    items: [
      { label: "Orders", href: "/admin/orders", icon: "orders" },
    ],
  },
  {
    title: "Storefront",
    items: [
      { label: "View Storefront", href: "/", icon: "storefront", exact: true },
    ],
  },
];

function SidebarIcon({ icon }: { icon: NavIcon }) {
  switch (icon) {
    case "dashboard":
      return (
        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
      );
    case "products":
      return (
        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      );
    case "add":
      return (
        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
      );
    case "orders":
      return (
        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      );
    case "storefront":
      return (
        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
        </svg>
      );
  }
}

function getInitials(admin: AdminUser | null): string {
  const source = (admin?.name || admin?.email || "AD").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || "AD";
}

interface AdminSidebarProps {
  admin: AdminUser | null;
  isOpen: boolean;
  isCollapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
}

export default function AdminSidebar({
  admin,
  isOpen,
  isCollapsed,
  onClose,
  onToggleCollapse,
}: AdminSidebarProps) {
  const pathname = usePathname() || "";

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const isActive = (item: NavItem) => {
    if (item.href === "/") return false;
    if (item.href === "/admin/products" && pathname.startsWith("/admin/products/") && pathname !== "/admin/products/new") {
      return true;
    }
    return item.exact ? pathname === item.href : pathname.startsWith(item.href);
  };

  return (
    <>
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-neutral-950/50 backdrop-blur-xs lg:hidden"
        />
      )}

      <aside
        aria-label="Admin sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex h-dvh flex-col border-r border-neutral-800/80 bg-[#0E0E12] text-neutral-200 transition-all duration-200 lg:translate-x-0 ${
          isCollapsed ? "lg:w-20" : "lg:w-64"
        } w-64 ${isOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div
          className={`flex h-20 shrink-0 items-center border-b border-neutral-800/80 px-4 ${
            isCollapsed
              ? "justify-between lg:flex-col lg:justify-center lg:gap-1.5 lg:px-2 lg:py-2"
              : "justify-between"
          }`}
        >
          <Link
            href="/admin/dashboard"
            onClick={onClose}
            className="flex min-w-0 items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white rounded-xl"
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 ${
                isCollapsed ? "lg:h-9 lg:w-9" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logoDevs.png"
                alt="ClothesDev"
                width={28}
                height={28}
                className="h-7 w-7 object-contain"
              />
            </div>
            <div className={`min-w-0 ${isCollapsed ? "lg:hidden" : ""}`}>
              <span className="block truncate text-sm font-bold tracking-wide text-white">
                ClothesDev
              </span>
              <span className="block truncate text-[11px] text-neutral-400">
                Admin Portal
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:hidden cursor-pointer"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`hidden items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:flex cursor-pointer ${
              isCollapsed ? "lg:h-6 lg:w-9" : "h-8 w-8"
            }`}
          >
            <svg
              className={`h-4 w-4 transition-transform duration-200 ${isCollapsed ? "rotate-180" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        </div>

        <nav aria-label="Admin Navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p
                className={`px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-neutral-400 ${
                  isCollapsed ? "lg:hidden" : ""
                }`}
              >
                {group.title}
              </p>
              {isCollapsed && (
                <div className="mx-2 my-2 hidden h-px bg-neutral-800 lg:block" aria-hidden="true" />
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      title={item.label}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                        isCollapsed ? "lg:justify-center lg:px-0" : ""
                      } ${
                        active
                          ? "bg-[#944434] font-semibold text-white shadow-xs"
                          : "text-neutral-300 hover:bg-neutral-800/80 hover:text-white"
                      }`}
                    >
                      <SidebarIcon icon={item.icon} />
                      <span className={`truncate ${isCollapsed ? "lg:hidden" : ""}`}>
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-neutral-800/80 p-3">
          <div
            className={`flex items-center gap-2.5 rounded-xl border border-neutral-800 bg-neutral-900/90 p-2.5 ${
              isCollapsed ? "lg:justify-center" : ""
            }`}
            title={admin ? `${admin.name} (${admin.email})` : "Administrator"}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-700 bg-neutral-800 text-xs font-semibold text-white">
              {getInitials(admin)}
            </div>
            <div className={`min-w-0 ${isCollapsed ? "lg:hidden" : ""}`}>
              <p className="truncate text-xs font-semibold text-white">
                {admin?.name || "Administrator"}
              </p>
              <p className="truncate text-[11px] text-neutral-400">
                {admin?.email || "Signed in"}
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

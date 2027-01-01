"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApiError,
  cancelOrder,
  customerChangePassword,
  customerGetOrders,
} from "@/lib/api";
import {
  CAMBODIA_PROVINCES,
  PHNOM_PENH_KHANS,
  toKhr,
} from "@/lib/cambodiaLocations";
import {
  CAMBODIA_PHONE_ERROR,
  TELEGRAM_ERROR,
  getNewPasswordError,
  isValidCambodiaPhone,
  isValidTelegram,
} from "@/lib/validation";
import { downloadInvoice } from "@/lib/downloadInvoice";
import { useAuth } from "@/context/AuthContext";
import { FieldError, fieldErrorProps } from "@/components/FieldError";
import type {
  CustomerOrdersSummary,
  CustomerProfilePayload,
  Order,
  User,
} from "@/types";

type AccountTab = "orders" | "profile";

type ProfileFieldErrors = Partial<
  Record<"name" | "phone" | "telegram" | "streetAddress", string>
>;
type PasswordFieldErrors = Partial<
  Record<"currentPassword" | "newPassword" | "confirmPassword", string>
>;

const INPUT_CLASS =
  "min-h-[44px] w-full border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 aria-invalid:border-ctrl-red";

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending_payment", label: "Pending Payment" },
  { value: "paid", label: "Paid" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const EMPTY_SUMMARY: CustomerOrdersSummary = {
  total: 0,
  pendingPayment: 0,
  active: 0,
  delivered: 0,
};

function getOrderStatusLabel(status?: string): string {
  switch (status) {
    case "paid":
      return "Paid";
    case "processing":
    case "confirmed":
      return "Processing";
    case "shipped":
    case "out_for_delivery":
      return "Shipped";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled";
    default:
      return "Pending Payment";
  }
}

function ProfileAddressForm({
  user,
  onSave,
}: {
  user: User;
  onSave: (payload: CustomerProfilePayload) => Promise<User>;
}) {
  const initialCity = user.address?.cityProvince || "Phnom Penh";
  const [profileName, setProfileName] = useState(user.name || "");
  const [profilePhone, setProfilePhone] = useState(user.phone || "");
  const [profileTelegram, setProfileTelegram] = useState(user.telegram || "");
  const [cityProvince, setCityProvince] = useState(initialCity);
  const [khanDistrict, setKhanDistrict] = useState(
    user.address?.khanDistrict ||
      (initialCity === "Phnom Penh" ? "Boeng Keng Kang (BKK)" : "")
  );
  const [sangkatCommune, setSangkatCommune] = useState(
    user.address?.sangkatCommune || ""
  );
  const [streetAddress, setStreetAddress] = useState(
    user.address?.streetAddress || ""
  );
  const [landmark, setLandmark] = useState(user.address?.landmark || "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [addressTouched, setAddressTouched] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  const clearFieldError = (field: keyof ProfileFieldErrors) =>
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    const cleanTelegram = profileTelegram.trim();
    const cleanStreet = streetAddress.trim();
    const errors: ProfileFieldErrors = {};
    if (profileName.trim().length < 2) {
      errors.name = "Full name must be at least 2 characters.";
    }
    if (!isValidCambodiaPhone(profilePhone)) {
      errors.phone = CAMBODIA_PHONE_ERROR;
    }
    if (cleanTelegram && !isValidTelegram(cleanTelegram)) {
      errors.telegram = TELEGRAM_ERROR;
    }
    if (cleanStreet && cleanStreet.length < 3) {
      errors.streetAddress = "Street address must be at least 3 characters.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setProfileError("Fix the highlighted fields, then save again.");
      return;
    }

    // Omitting address leaves the saved one unchanged; only Clear Saved Address sends null.
    const savesAddress = Boolean(user.address) || addressTouched;

    setProfileSaving(true);
    try {
      await onSave({
        name: profileName.trim(),
        phone: profilePhone.trim(),
        telegram: cleanTelegram,
        ...(savesAddress && {
          address: {
            cityProvince,
            khanDistrict: khanDistrict.trim(),
            sangkatCommune: sangkatCommune.trim(),
            streetAddress: cleanStreet,
            landmark: landmark.trim(),
          },
        }),
      });
      setProfileSuccess(
        savesAddress ? "Profile and delivery address saved." : "Profile saved."
      );
    } catch (err) {
      setProfileError(
        err instanceof ApiError
          ? err.message
          : "Unable to save profile changes. Please try again."
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const handleClearAddress = async () => {
    setProfileError(null);
    setProfileSuccess(null);
    setProfileSaving(true);
    try {
      await onSave({ address: null });
      setCityProvince("Phnom Penh");
      setKhanDistrict(PHNOM_PENH_KHANS[0]);
      setSangkatCommune("");
      setStreetAddress("");
      setLandmark("");
      clearFieldError("streetAddress");
      setAddressTouched(false);
      setConfirmClear(false);
      setProfileSuccess("Saved address cleared.");
    } catch (err) {
      setProfileError(
        err instanceof ApiError
          ? err.message
          : "Unable to clear your saved address. Please try again."
      );
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSaveProfile}
      className="space-y-5 border border-border bg-paper p-6 lg:col-span-7"
      noValidate
    >
      <div className="border-b border-border pb-3">
        <h2 className="type-display text-xl text-ink">
          Profile &amp; Saved Address
        </h2>
        <p className="mt-1 font-mono text-xs text-ink-soft">
          Used to prefill checkout. Past order invoices keep their original
          delivery snapshot.
        </p>
      </div>

      {profileError && (
        <div
          role="alert"
          className="border border-ctrl-red/40 bg-ctrl-red/10 p-3 font-mono text-xs text-ctrl-red"
        >
          {profileError}
        </div>
      )}
      {profileSuccess && (
        <div
          role="status"
          className="border border-sage/40 bg-sage/10 p-3 font-mono text-xs text-sage"
        >
          {profileSuccess}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="profile-name"
            className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
          >
            Full Name
          </label>
          <input
            id="profile-name"
            type="text"
            value={profileName}
            onChange={(e) => {
              setProfileName(e.target.value);
              clearFieldError("name");
            }}
            {...fieldErrorProps("profile-name-error", fieldErrors.name)}
            className={INPUT_CLASS}
          />
          <FieldError id="profile-name-error" message={fieldErrors.name} />
        </div>

        <div>
          <label
            htmlFor="profile-phone"
            className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
          >
            Phone Number
          </label>
          <input
            id="profile-phone"
            type="tel"
            value={profilePhone}
            onChange={(e) => {
              setProfilePhone(e.target.value);
              clearFieldError("phone");
            }}
            {...fieldErrorProps("profile-phone-error", fieldErrors.phone)}
            className={INPUT_CLASS}
          />
          <FieldError id="profile-phone-error" message={fieldErrors.phone} />
        </div>
      </div>

      <div>
        <label
          htmlFor="profile-telegram"
          className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
        >
          Telegram Username (Optional)
        </label>
        <input
          id="profile-telegram"
          type="text"
          value={profileTelegram}
          onChange={(e) => {
            setProfileTelegram(e.target.value);
            clearFieldError("telegram");
          }}
          {...fieldErrorProps("profile-telegram-error", fieldErrors.telegram)}
          placeholder="@username"
          className={INPUT_CLASS}
        />
        <FieldError id="profile-telegram-error" message={fieldErrors.telegram} />
      </div>

      <div
        className="space-y-5 border-t border-border pt-4"
        onChange={() => setAddressTouched(true)}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-city"
              className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
            >
              City / Province
            </label>
            <select
              id="profile-city"
              value={cityProvince}
              onChange={(e) => {
                const nextCity = e.target.value;
                setCityProvince(nextCity);
                // A district never carries over between provinces.
                setKhanDistrict(
                  nextCity === "Phnom Penh" ? PHNOM_PENH_KHANS[0] : ""
                );
              }}
              className={INPUT_CLASS}
            >
              {CAMBODIA_PROVINCES.map((prov) => (
                <option key={prov} value={prov}>
                  {prov}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="profile-khan"
              className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
            >
              {cityProvince === "Phnom Penh"
                ? "Khan / District"
                : "District / Krong"}
            </label>
            {cityProvince === "Phnom Penh" ? (
              <select
                id="profile-khan"
                value={khanDistrict}
                onChange={(e) => setKhanDistrict(e.target.value)}
                className={INPUT_CLASS}
              >
                {PHNOM_PENH_KHANS.map((khan) => (
                  <option key={khan} value={khan}>
                    {khan}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="profile-khan"
                type="text"
                value={khanDistrict}
                onChange={(e) => setKhanDistrict(e.target.value)}
                placeholder="e.g. Krong Siem Reap"
                className={INPUT_CLASS}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-sangkat"
              className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
            >
              Sangkat / Commune
            </label>
            <input
              id="profile-sangkat"
              type="text"
              value={sangkatCommune}
              onChange={(e) => setSangkatCommune(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="profile-street"
              className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
            >
              Street &amp; House Number
            </label>
            <input
              id="profile-street"
              type="text"
              value={streetAddress}
              onChange={(e) => {
                setStreetAddress(e.target.value);
                clearFieldError("streetAddress");
              }}
              {...fieldErrorProps("profile-street-error", fieldErrors.streetAddress)}
              placeholder="House #42, Street 310"
              className={INPUT_CLASS}
            />
            <FieldError id="profile-street-error" message={fieldErrors.streetAddress} />
          </div>
        </div>

        <div>
          <label
            htmlFor="profile-landmark"
            className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
          >
            Nearby Landmark (Optional)
          </label>
          <input
            id="profile-landmark"
            type="text"
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="Near Brown Coffee BKK57"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={profileSaving}
          className="type-label min-h-[44px] cursor-pointer bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
        >
          {profileSaving ? "Saving..." : "Save Profile"}
        </button>
        {user.address && !confirmClear && (
          <button
            type="button"
            disabled={profileSaving}
            onClick={() => setConfirmClear(true)}
            className="type-label min-h-[44px] cursor-pointer border border-border-strong bg-paper px-4 py-3 text-xs uppercase tracking-widest text-ink transition-colors hover:border-ctrl-red hover:text-ctrl-red disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear Saved Address
          </button>
        )}
      </div>

      {user.address && confirmClear && (
        <div
          role="group"
          aria-label="Confirm clearing saved address"
          className="flex flex-wrap items-center gap-3 border border-border-strong bg-canvas p-3 font-mono text-xs text-ink"
        >
          <p>Remove this address from your account? Past orders keep theirs.</p>
          <button
            type="button"
            autoFocus
            disabled={profileSaving}
            onClick={() => void handleClearAddress()}
            className="min-h-[44px] cursor-pointer border border-ctrl-red px-4 py-2 uppercase tracking-wider text-ctrl-red disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear Address
          </button>
          <button
            type="button"
            disabled={profileSaving}
            onClick={() => setConfirmClear(false)}
            className="min-h-[44px] cursor-pointer border border-border-strong px-4 py-2 uppercase tracking-wider hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            Keep Address
          </button>
        </div>
      )}
    </form>
  );
}

export default function AccountPage() {
  const router = useRouter();
  const { user, isLoaded, logout, updateProfile } = useAuth();

  const [activeTab, setActiveTab] = useState<AccountTab>("orders");

  // Order history state
  const [orders, setOrders] = useState<Order[]>([]);
  const [summary, setSummary] = useState<CustomerOrdersSummary>(EMPTY_SUMMARY);
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmCancelId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmCancelId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmCancelId]);

  const handleConfirmCancelOrder = async (order: Order) => {
    setCancellingId(order.id);
    setCancelError(null);
    try {
      await cancelOrder(order.id, order.receiptToken);
      setConfirmCancelId(null);
      setOrdersLoading(true);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setCancelError(
        err instanceof ApiError
          ? err.message
          : "Unable to cancel this order right now. Please try again."
      );
    } finally {
      setCancellingId(null);
    }
  };

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordFieldErrors, setPasswordFieldErrors] =
    useState<PasswordFieldErrors>({});
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (isLoaded && !user) {
      router.replace("/login?redirect=/account");
    }
  }, [isLoaded, user, router]);

  useEffect(() => {
    if (!isLoaded || !user) {
      return;
    }
    let cancelled = false;
    customerGetOrders({
      status: statusFilter,
      page,
      perPage: 10,
    })
      .then((data) => {
        if (cancelled) return;
        setOrders(data.orders || []);
        setSummary(data.summary || EMPTY_SUMMARY);
        setTotalOrders(data.total || 0);
        setTotalPages(Math.max(1, data.pages || 1));
        setOrdersError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setOrdersError(
          err instanceof ApiError
            ? err.message
            : "Unable to load your order history right now."
        );
      })
      .finally(() => {
        if (!cancelled) {
          setOrdersLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, user, statusFilter, page, reloadTick]);

  const handleLogout = async () => {
    await logout();
    router.push("/");
    router.refresh();
  };

  const handleRetryOrders = () => {
    setOrdersLoading(true);
    setOrdersError(null);
    setReloadTick((t) => t + 1);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    const errors: PasswordFieldErrors = {};
    if (!currentPassword) {
      errors.currentPassword = "Enter your current password.";
    }
    const newPasswordError = getNewPasswordError(newPassword);
    if (newPasswordError) {
      errors.newPassword = newPasswordError;
    } else if (newPassword === currentPassword) {
      errors.newPassword =
        "New password must be different from your current password.";
    } else if (newPassword !== confirmPassword) {
      errors.confirmPassword = "New password and confirmation do not match.";
    }
    setPasswordFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setPasswordError("Fix the highlighted fields, then try again.");
      return;
    }

    setPasswordSaving(true);
    try {
      await customerChangePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Password updated successfully.");
    } catch (err) {
      setPasswordError(
        err instanceof ApiError
          ? err.message
          : "Unable to update password. Please try again."
      );
    } finally {
      setPasswordSaving(false);
    }
  };

  if (!isLoaded || !user) {
    return (
      <div
        className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-6"
        role="status"
        aria-label="Loading account"
      >
        <div className="h-24 w-full animate-pulse border border-border bg-surface" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-20 animate-pulse border border-border bg-paper"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Account header */}
      <div className="flex flex-col gap-4 border-b-2 border-ink pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink font-mono text-base font-bold text-paper">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <span className="type-label text-[10px] uppercase tracking-widest text-ink-soft">
              Customer Account
            </span>
            <h1 className="type-display mt-0.5 text-2xl text-ink sm:text-3xl">
              {user.name}
            </h1>
            <p className="mt-0.5 font-mono text-xs text-ink-soft">
              {user.email}
              {user.phone ? ` · ${user.phone}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/catalog"
            className="type-label inline-flex min-h-[44px] items-center justify-center border border-border-strong bg-paper px-5 py-2.5 text-xs uppercase tracking-wider text-ink transition-colors hover:border-ink"
          >
            Continue Shopping
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="type-label inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-border bg-canvas px-5 py-2.5 text-xs uppercase tracking-wider text-ink-soft transition-colors hover:border-ctrl-red hover:text-ctrl-red"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Real DB summary row */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="border border-border bg-paper p-5">
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
            Total Orders
          </span>
          <p className="type-display mt-1.5 text-3xl text-ink">
            {summary.total}
          </p>
        </div>
        <div className="border border-border bg-paper p-5">
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
            Pending Payment
          </span>
          <p className="type-display mt-1.5 text-3xl text-ctrl-red">
            {summary.pendingPayment}
          </p>
        </div>
        <div className="border border-border bg-paper p-5">
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
            In Progress
          </span>
          <p className="type-display mt-1.5 text-3xl text-ink">
            {summary.active}
          </p>
        </div>
        <div className="border border-border bg-paper p-5">
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
            Delivered
          </span>
          <p className="type-display mt-1.5 text-3xl text-sage">
            {summary.delivered}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Account sections"
        className="flex border-b border-border gap-6"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "orders"}
          onClick={() => setActiveTab("orders")}
          className={`min-h-[44px] cursor-pointer border-b-2 pb-2 font-mono text-xs uppercase tracking-wider transition-colors ${
            activeTab === "orders"
              ? "border-ink font-bold text-ink"
              : "border-transparent text-ink-soft hover:text-ink"
          }`}
        >
          Order History ({summary.total})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "profile"}
          onClick={() => setActiveTab("profile")}
          className={`min-h-[44px] cursor-pointer border-b-2 pb-2 font-mono text-xs uppercase tracking-wider transition-colors ${
            activeTab === "profile"
              ? "border-ink font-bold text-ink"
              : "border-transparent text-ink-soft hover:text-ink"
          }`}
        >
          Profile &amp; Security
        </button>
      </div>

      {activeTab === "orders" && (
        <section aria-label="Order History" className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((filter) => {
              const isActive = statusFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => {
                    setOrdersLoading(true);
                    setOrdersError(null);
                    setStatusFilter(filter.value);
                    setPage(1);
                  }}
                  className={`min-h-[36px] cursor-pointer border px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                    isActive
                      ? "border-ink bg-ink text-paper"
                      : "border-border bg-paper text-ink-soft hover:border-ink hover:text-ink"
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          {ordersError && (
            <div
              role="alert"
              className="flex flex-col gap-3 border border-ctrl-red/40 bg-ctrl-red/10 p-4 font-mono text-xs text-ctrl-red sm:flex-row sm:items-center sm:justify-between"
            >
              <span>{ordersError}</span>
              <button
                type="button"
                onClick={handleRetryOrders}
                className="type-label min-h-[36px] cursor-pointer border border-ctrl-red bg-paper px-4 py-1.5 text-[11px] uppercase tracking-wider text-ctrl-red hover:bg-ctrl-red hover:text-paper"
              >
                Retry
              </button>
            </div>
          )}

          {cancelError && (
            <div
              role="alert"
              className="border border-ctrl-red/40 bg-ctrl-red/10 p-4 font-mono text-xs text-ctrl-red"
            >
              {cancelError}
            </div>
          )}

          {ordersLoading ? (
            <div className="space-y-4" role="status" aria-label="Loading orders">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-36 w-full animate-pulse border border-border bg-paper"
                />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="border border-border bg-paper p-10 text-center">
              <p className="type-display text-xl text-ink">
                {statusFilter === "all"
                  ? "No orders yet"
                  : "No orders match this status"}
              </p>
              <p className="mt-2 font-mono text-xs text-ink-soft">
                {statusFilter === "all"
                  ? "Orders placed while signed in will appear here with invoices and payment links."
                  : "Try selecting another status filter to view all orders."}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrdersLoading(true);
                      setOrdersError(null);
                      setStatusFilter("all");
                      setPage(1);
                    }}
                    className="type-label min-h-[44px] cursor-pointer border border-border-strong bg-canvas px-5 py-2.5 text-xs uppercase tracking-wider text-ink hover:border-ink"
                  >
                    Show All Orders
                  </button>
                )}
                <Link
                  href="/catalog"
                  className="type-label inline-flex min-h-[44px] items-center justify-center bg-ink px-6 py-2.5 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft"
                >
                  Browse Catalog
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const isCancelled = order.status === "cancelled";
                const isPaid =
                  order.status === "paid" || order.paymentStatus === "paid";
                const isPendingKhqr =
                  order.customer.paymentMethod === "khqr" &&
                  !isPaid &&
                  !isCancelled &&
                  order.paymentStatus !== "expired";
                const invoiceHref = order.receiptToken
                  ? `/invoice/${order.id}?token=${encodeURIComponent(order.receiptToken)}`
                  : `/invoice/${order.id}`;

                return (
                  <article
                    key={order.id}
                    className="border border-border bg-paper overflow-hidden"
                  >
                    <div className="flex flex-col gap-3 border-b border-border bg-canvas/50 p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-ink">
                            {order.id}
                          </span>
                          <span
                            className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                              isCancelled
                                ? "border-ctrl-red/40 bg-ctrl-red/10 text-ctrl-red"
                                : isPaid || order.status === "delivered"
                                  ? "border-sage/40 bg-sage/10 text-sage"
                                  : "border-border-strong bg-surface text-ink"
                            }`}
                          >
                            {getOrderStatusLabel(order.status)}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-ink-soft">
                          Placed{" "}
                          {new Date(order.createdAt).toLocaleDateString(
                            "en-US",
                            {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            }
                          )}
                          {order.trackingNumber
                            ? ` · Tracking: ${order.trackingNumber}`
                            : ""}
                        </p>
                      </div>

                      <div className="text-left font-mono sm:text-right">
                        <p className="text-base font-bold text-ink">
                          ${order.total.toFixed(2)} USD
                        </p>
                        <p className="text-[11px] text-ink-soft">
                          {toKhr(order.total)}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
                      <ul className="space-y-2 lg:col-span-7">
                        {order.items.map((item, idx) => (
                          <li
                            key={`${order.id}-${item.productId}-${item.size ?? "one"}-${idx}`}
                            className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 text-xs last:border-b-0 last:pb-0"
                          >
                            <div>
                              <span className="font-semibold text-ink">
                                {item.title}
                              </span>
                              <span className="ml-2 font-mono text-[11px] text-ink-soft">
                                {item.size ? `Size ${item.size} · ` : ""}Qty{" "}
                                {item.quantity}
                              </span>
                            </div>
                            <span className="font-mono font-semibold text-ink">
                              ${(item.price * item.quantity).toFixed(2)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="space-y-1 text-xs lg:col-span-5 lg:border-l lg:border-border lg:pl-6">
                        <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
                          Shipped To
                        </p>
                        <p className="font-semibold text-ink">
                          {order.customer.name}
                        </p>
                        <p className="text-ink-soft">
                          {order.customer.address}
                        </p>
                        <p className="font-mono text-[11px] text-ink-soft">
                          Payment:{" "}
                          {order.customer.paymentMethod === "khqr"
                            ? "KHQR"
                            : order.customer.paymentMethod === "cod"
                              ? "Cash on Delivery"
                              : "Card"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-canvas/30 px-5 py-3">
                      {isPendingKhqr &&
                        (confirmCancelId === order.id ? (
                          <div
                            role="group"
                            aria-label={`Confirm cancelling order ${order.id}`}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <button
                              type="button"
                              disabled={cancellingId === order.id}
                              onClick={() => void handleConfirmCancelOrder(order)}
                              className="type-label inline-flex min-h-[40px] cursor-pointer items-center justify-center bg-ctrl-red px-4 py-2 text-[11px] uppercase tracking-wider text-paper transition-colors hover:bg-terracotta-dark disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {cancellingId === order.id
                                ? "Cancelling..."
                                : "Confirm Cancel"}
                            </button>
                            <button
                              type="button"
                              disabled={cancellingId === order.id}
                              onClick={() => setConfirmCancelId(null)}
                              className="type-label inline-flex min-h-[40px] cursor-pointer items-center justify-center border border-border-strong bg-paper px-3 py-2 text-[11px] uppercase tracking-wider text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelError(null);
                              setConfirmCancelId(order.id);
                            }}
                            className="type-label inline-flex min-h-[40px] cursor-pointer items-center justify-center border border-ctrl-red/60 bg-paper px-4 py-2 text-[11px] uppercase tracking-wider text-ctrl-red transition-colors hover:bg-ctrl-red hover:text-paper"
                          >
                            Cancel Order
                          </button>
                        ))}
                      {isPendingKhqr && (
                        <Link
                          href={invoiceHref}
                          className="type-label inline-flex min-h-[40px] items-center justify-center bg-ctrl-red px-4 py-2 text-[11px] uppercase tracking-wider text-paper transition-colors hover:opacity-90"
                        >
                          Complete KHQR Payment
                        </Link>
                      )}
                      <Link
                        href={invoiceHref}
                        className="type-label inline-flex min-h-[40px] items-center justify-center bg-ink px-4 py-2 text-[11px] uppercase tracking-wider text-paper transition-colors hover:bg-ink-soft"
                      >
                        View Invoice
                      </Link>
                      <button
                        type="button"
                        onClick={() => downloadInvoice(order)}
                        className="type-label inline-flex min-h-[40px] cursor-pointer items-center justify-center border border-border-strong bg-paper px-4 py-2 text-[11px] uppercase tracking-wider text-ink transition-colors hover:border-ink"
                      >
                        Download Invoice (.html)
                      </button>
                    </div>
                  </article>
                );
              })}

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border pt-4 font-mono text-xs">
                  <span className="text-ink-soft">
                    Page {page} of {totalPages} ({totalOrders} orders)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => {
                        setOrdersLoading(true);
                        setOrdersError(null);
                        setPage((p) => Math.max(1, p - 1));
                      }}
                      className="min-h-[38px] cursor-pointer border border-border-strong bg-paper px-4 py-1.5 uppercase tracking-wider text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => {
                        setOrdersLoading(true);
                        setOrdersError(null);
                        setPage((p) => Math.min(totalPages, p + 1));
                      }}
                      className="min-h-[38px] cursor-pointer border border-border-strong bg-paper px-4 py-1.5 uppercase tracking-wider text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab === "profile" && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <ProfileAddressForm
            key={user.id}
            user={user}
            onSave={updateProfile}
          />

          {/* Change password form */}
          <form
            onSubmit={handleChangePassword}
            className="space-y-5 border border-border bg-paper p-6 lg:col-span-5 h-fit"
            noValidate
          >
            <div className="border-b border-border pb-3">
              <h2 className="type-display text-xl text-ink">Change Password</h2>
              <p className="mt-1 font-mono text-xs text-ink-soft">
                Minimum 8 characters, different from your current password.
              </p>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="border border-ctrl-red/40 bg-ctrl-red/10 p-3 font-mono text-xs text-ctrl-red"
              >
                {passwordError}
              </div>
            )}
            {passwordSuccess && (
              <div
                role="status"
                className="border border-sage/40 bg-sage/10 p-3 font-mono text-xs text-sage"
              >
                {passwordSuccess}
              </div>
            )}

            <div>
              <label
                htmlFor="current-password"
                className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
              >
                Current Password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPasswordFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                }}
                {...fieldErrorProps(
                  "current-password-error",
                  passwordFieldErrors.currentPassword
                )}
                className={INPUT_CLASS}
              />
              <FieldError
                id="current-password-error"
                message={passwordFieldErrors.currentPassword}
              />
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
              >
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPasswordFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                }}
                {...fieldErrorProps(
                  "new-password-error",
                  passwordFieldErrors.newPassword
                )}
                className={INPUT_CLASS}
              />
              <FieldError
                id="new-password-error"
                message={passwordFieldErrors.newPassword}
              />
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="type-label mb-1 block text-[11px] uppercase tracking-wider text-ink"
              >
                Confirm New Password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPasswordFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }}
                {...fieldErrorProps(
                  "confirm-password-error",
                  passwordFieldErrors.confirmPassword
                )}
                className={INPUT_CLASS}
              />
              <FieldError
                id="confirm-password-error"
                message={passwordFieldErrors.confirmPassword}
              />
            </div>

            <button
              type="submit"
              disabled={passwordSaving}
              className="type-label min-h-[44px] w-full cursor-pointer bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              {passwordSaving ? "Updating..." : "Update Password"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

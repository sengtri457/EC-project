"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { getCartLineKey } from "@/lib/cartKey";
import { useAuth, DEMO_USERS } from "@/context/AuthContext";
import type { KhqrPayload, Order, ShippingMethod } from "@/types";
import {
  validateCustomer,
  type ValidationErrors,
  type CheckoutFormState,
} from "@/lib/validation";
import { ApiError, createOrder } from "@/lib/api";
import {
  CAMBODIA_PROVINCES,
  PHNOM_PENH_KHANS,
  toKhr,
} from "@/lib/cambodiaLocations";
import {
  calculateOrderTotals,
  FREE_PP_SHIPPING_THRESHOLD,
} from "@/lib/pricing";
import OrderStepper from "@/components/OrderStepper";
import KhqrPaymentPanel from "@/components/KhqrPaymentPanel";

export default function CheckoutPage() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<{
    order: Order;
    khqr: KhqrPayload;
    receiptToken?: string;
  } | null>(null);

  const {
    isLoaded,
    selectedItems: items,
    selectedItemCount: itemCount,
    selectedSubtotal: subtotal,
    removeSelectedItems,
  } = useCart();
  const { user, loginWithDemo } = useAuth();

  const [formData, setFormData] = useState<CheckoutFormState>({
    name: "",
    email: "",
    phone: "",
    telegram: "",
    address: "",
    cityProvince: "Phnom Penh",
    khanDistrict: "Boeng Keng Kang (BKK)",
    sangkatCommune: "Boeung Keng Kang 1",
    streetAddress: "",
    landmark: "",
    shippingMethod: "phnom_penh_express",
    paymentMethod: "khqr",
    cardNumber: "4242 •••• •••• 4242",
    cardExpiry: "12/28",
    cardCvc: "888",
    orderNotes: "",
  });

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isSubmitted && !pendingPayment && isLoaded && items.length === 0) {
      router.replace("/cart");
    }
  }, [isLoaded, items.length, isSubmitted, pendingPayment, router]);

  const activeShippingMethod: ShippingMethod =
    formData.cityProvince !== "Phnom Penh"
      ? "provincial"
      : formData.shippingMethod || "phnom_penh_express";

  const totals = calculateOrderTotals(
    subtotal,
    activeShippingMethod,
    formData.cityProvince
  );

  const handleChange = (field: keyof CheckoutFormState, value: string) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "cityProvince") {
        if (value !== "Phnom Penh") {
          next.shippingMethod = "provincial";
        } else {
          if (prev.shippingMethod === "provincial") {
            next.shippingMethod = "phnom_penh_express";
          }
          if (!PHNOM_PENH_KHANS.includes(prev.khanDistrict || "")) {
            next.khanDistrict = PHNOM_PENH_KHANS[0];
          }
        }
      }
      return next;
    });
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleBlur = (field: keyof CheckoutFormState) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const result = validateCustomer(formData);
    if (result.errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: result.errors[field] }));
    }
  };

  const handleAutofillAccount = () => {
    if (!user) return;
    const cityProvince = user.address?.cityProvince || "Phnom Penh";
    setFormData((prev) => ({
      ...prev,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      telegram: user.telegram || "",
      cityProvince,
      khanDistrict:
        user.address?.khanDistrict ||
        (cityProvince === "Phnom Penh" ? "Boeng Keng Kang (BKK)" : ""),
      sangkatCommune: user.address?.sangkatCommune || "",
      streetAddress:
        user.address?.streetAddress || user.address?.street || "",
      landmark: user.address?.landmark || "",
      shippingMethod:
        cityProvince === "Phnom Penh" ? "phnom_penh_express" : "provincial",
    }));
    setErrors({});
  };

  const handleApplyDemoProfile = (demoIndex: number) => {
    const demo = DEMO_USERS[demoIndex];
    if (!demo) return;
    loginWithDemo(demoIndex);
    const cityProvince = demo.address?.cityProvince || "Phnom Penh";
    setFormData((prev) => ({
      ...prev,
      name: demo.name,
      email: demo.email,
      phone: demo.phone || "",
      telegram: demo.telegram || "",
      cityProvince,
      khanDistrict: demo.address?.khanDistrict || "",
      sangkatCommune: demo.address?.sangkatCommune || "",
      streetAddress: demo.address?.streetAddress || "",
      landmark: demo.address?.landmark || "",
      shippingMethod:
        cityProvince === "Phnom Penh" ? "phnom_penh_express" : "provincial",
    }));
    setErrors({});
  };

  const buildInvoiceHref = (orderId: string, token?: string) =>
    token
      ? `/invoice/${orderId}?token=${encodeURIComponent(token)}`
      : `/invoice/${orderId}`;

  const handleKhqrConfirmed = (updatedOrder: Order) => {
    const token = pendingPayment?.receiptToken;
    setIsSubmitted(true);
    removeSelectedItems();
    startTransition(() => {
      router.push(buildInvoiceHref(updatedOrder.id, token));
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const allTouched: Record<string, boolean> = {
      name: true,
      email: true,
      phone: true,
      cityProvince: true,
      streetAddress: true,
    };
    if (formData.cityProvince === "Phnom Penh") {
      allTouched.khanDistrict = true;
    }
    if (formData.paymentMethod === "card") {
      allTouched.cardNumber = true;
      allTouched.cardExpiry = true;
      allTouched.cardCvc = true;
    }
    setTouched(allTouched);

    const validation = validateCustomer(formData);
    if (!validation.isValid) {
      setErrors(validation.errors);
      setSubmitError("Please fix the highlighted fields below before placing your order.");
      const firstErrorKey = Object.keys(validation.errors)[0];
      const elem = document.getElementById(`field-${firstErrorKey}`);
      if (elem) elem.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const fullAddressString = [
      formData.streetAddress?.trim(),
      formData.sangkatCommune ? `Sangkat ${formData.sangkatCommune.trim()}` : null,
      formData.khanDistrict ? `Khan ${formData.khanDistrict.trim()}` : null,
      formData.cityProvince,
      formData.landmark ? `(Landmark: ${formData.landmark.trim()})` : null,
      "Cambodia",
    ]
      .filter(Boolean)
      .join(", ");

    setIsSubmitting(true);
    try {
      const response = await createOrder({
        customer: {
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          telegram: formData.telegram?.trim() || undefined,
          address: fullAddressString,
          cityProvince: formData.cityProvince,
          khanDistrict: formData.khanDistrict?.trim() || undefined,
          sangkatCommune: formData.sangkatCommune?.trim() || undefined,
          streetAddress: formData.streetAddress.trim(),
          landmark: formData.landmark?.trim() || undefined,
          shippingMethod: activeShippingMethod,
          paymentMethod: formData.paymentMethod || "khqr",
          orderNotes: formData.orderNotes?.trim() || undefined,
        },
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          size: item.size,
        })),
        currency: "USD",
      });

      if (
        (formData.paymentMethod || "khqr") === "khqr" &&
        response.khqr
      ) {
        setPendingPayment({
          order: response.order,
          khqr: response.khqr,
          receiptToken: response.receiptToken,
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setIsSubmitted(true);
        removeSelectedItems();
        startTransition(() => {
          router.push(buildInvoiceHref(response.order.id, response.receiptToken));
        });
      }
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Unable to place your order right now. Please try again.";
      setSubmitError(message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isLoaded || (items.length === 0 && !isSubmitted && !pendingPayment)) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-7xl items-center justify-center px-4 py-16">
        <div className="flex flex-col items-center gap-3 text-ink-soft">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
          <p className="text-xs font-mono uppercase tracking-wider">
            Loading checkout...
          </p>
        </div>
      </div>
    );
  }

  if (pendingPayment) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <OrderStepper currentStep={2} />

        <div className="text-center space-y-1">
          <span className="type-label text-xs uppercase tracking-widest text-ink-soft block">
            Order Saved · Awaiting KHQR Payment
          </span>
          <h1 className="type-display text-2xl sm:text-3xl font-semibold text-ink">
            Complete Payment for {pendingPayment.order.id}
          </h1>
          <p className="text-xs font-mono text-ink-soft">
            Your inventory is reserved. Complete the KHQR scan below to confirm
            your order.
          </p>
        </div>

        <KhqrPaymentPanel
          order={pendingPayment.order}
          khqr={pendingPayment.khqr}
          receiptToken={pendingPayment.receiptToken}
          onPaymentConfirmed={handleKhqrConfirmed}
        />

        <div className="text-center">
          <Link
            href={buildInvoiceHref(
              pendingPayment.order.id,
              pendingPayment.receiptToken
            )}
            className="text-xs font-mono text-ink-soft hover:text-ink underline underline-offset-4"
          >
            View Order Status Page &rarr;
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <OrderStepper currentStep={2} />

      <div className="mb-6 border-b-2 border-ink pb-4 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
        <div>
          <span className="type-label text-xs uppercase tracking-widest text-ink-soft block">
            Step 2 of 3
          </span>
          <h1 className="type-display text-2xl sm:text-3xl font-semibold text-ink mt-0.5">
            Delivery &amp; Payment Details
          </h1>
        </div>
        <div className="text-xs font-mono text-ink-soft flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-forest" />
          <span>Cambodia Direct Delivery (Doorstep &amp; Express)</span>
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 px-4 py-3 text-xs font-mono text-ctrl-red"
        >
          {submitError}
        </div>
      )}

      <div className="mb-8 border border-border bg-paper p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
        <div className="text-xs">
          <span className="font-semibold text-ink">
            Cambodia Express Autofill:
          </span>{" "}
          <span className="text-ink-soft font-mono">
            {user
              ? `Signed in as ${user.name}`
              : "Pre-fill realistic Cambodia address"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user && (
            <button
              type="button"
              onClick={handleAutofillAccount}
              className="border border-ink bg-canvas px-3 py-1.5 text-[11px] font-mono text-ink hover:bg-paper transition-all cursor-pointer"
            >
              Autofill Account Details
            </button>
          )}
          <button
            type="button"
            onClick={() => handleApplyDemoProfile(0)}
            className="border border-border bg-canvas px-3 py-1.5 text-[11px] font-mono text-ink hover:border-ink hover:bg-paper transition-all cursor-pointer"
          >
            Sophea (Phnom Penh - BKK1)
          </button>
          <button
            type="button"
            onClick={() => handleApplyDemoProfile(1)}
            className="border border-border bg-canvas px-3 py-1.5 text-[11px] font-mono text-ink hover:border-ink hover:bg-paper transition-all cursor-pointer"
          >
            Vireak (Siem Reap - Wat Bo)
          </button>
          {!user && (
            <Link
              href="/login?redirect=/checkout"
              className="text-[11px] font-mono text-ink-soft hover:text-ink underline ml-1"
            >
              Sign In &rarr;
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <form onSubmit={handleSubmit} noValidate className="space-y-8">
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-mono font-bold text-paper">
                  1
                </span>
                <h2 className="type-label text-xs uppercase tracking-widest text-ink font-semibold">
                  Customer &amp; Courier Contact
                </h2>
              </div>

              <div id="field-name">
                <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                  Recipient Full Name <span className="text-ctrl-red">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleChange("name", e.target.value)}
                  onBlur={() => handleBlur("name")}
                  placeholder="e.g. Sophea Chan"
                  className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                    touched.name && errors.name
                      ? "border-ctrl-red"
                      : "border-border focus:border-ink"
                  }`}
                />
                {touched.name && errors.name && (
                  <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div id="field-phone">
                  <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                    Phone Number <span className="text-ctrl-red">*</span>
                  </label>
                  <input
                    inputMode="tel"
                    autoComplete="tel"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => handleChange("phone", e.target.value)}
                    onBlur={() => handleBlur("phone")}
                    placeholder="e.g. 012 345 678"
                    className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                      touched.phone && errors.phone
                        ? "border-ctrl-red"
                        : "border-border focus:border-ink"
                    }`}
                  />
                  {touched.phone && errors.phone && (
                    <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                      {errors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                    Telegram Username{" "}
                    <span className="text-ink-soft text-[10px] lowercase">
                      (optional)
                    </span>
                  </label>
                  <input
                    type="text"
                    value={formData.telegram || ""}
                    onChange={(e) => handleChange("telegram", e.target.value)}
                    placeholder="e.g. @sopheachan"
                    className="w-full border border-border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:border-ink focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div id="field-email">
                <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                  Email Address <span className="text-ctrl-red">*</span>
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={formData.email}
                  onChange={(e) => handleChange("email", e.target.value)}
                  onBlur={() => handleBlur("email")}
                  placeholder="receipt@gmail.com"
                  className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                    touched.email && errors.email
                      ? "border-ctrl-red"
                      : "border-border focus:border-ink"
                  }`}
                />
                {touched.email && errors.email && (
                  <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                    {errors.email}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-mono font-bold text-paper">
                  2
                </span>
                <h2 className="type-label text-xs uppercase tracking-widest text-ink font-semibold">
                  Delivery Destination in Cambodia
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div id="field-cityProvince">
                  <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                    City / Province <span className="text-ctrl-red">*</span>
                  </label>
                  <select
                    value={formData.cityProvince}
                    onChange={(e) =>
                      handleChange("cityProvince", e.target.value)
                    }
                    className="w-full border border-border bg-paper px-3.5 py-2.5 text-xs text-ink focus:border-ink focus:outline-none font-mono"
                  >
                    {CAMBODIA_PROVINCES.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                </div>

                {formData.cityProvince === "Phnom Penh" ? (
                  <div id="field-khanDistrict">
                    <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                      Khan / District <span className="text-ctrl-red">*</span>
                    </label>
                    <select
                      value={formData.khanDistrict}
                      onChange={(e) =>
                        handleChange("khanDistrict", e.target.value)
                      }
                      className="w-full border border-border bg-paper px-3.5 py-2.5 text-xs text-ink focus:border-ink focus:outline-none font-mono"
                    >
                      {PHNOM_PENH_KHANS.map((khan) => (
                        <option key={khan} value={khan}>
                          {khan}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                      District / Krong
                    </label>
                    <input
                      type="text"
                      value={formData.khanDistrict || ""}
                      onChange={(e) =>
                        handleChange("khanDistrict", e.target.value)
                      }
                      placeholder="e.g. Krong Siem Reap"
                      className="w-full border border-border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:border-ink focus:outline-none font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                    Sangkat / Commune
                  </label>
                  <input
                    type="text"
                    value={formData.sangkatCommune || ""}
                    onChange={(e) =>
                      handleChange("sangkatCommune", e.target.value)
                    }
                    placeholder="e.g. Boeung Keng Kang 1"
                    className="w-full border border-border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:border-ink focus:outline-none font-mono"
                  />
                </div>

                <div id="field-streetAddress">
                  <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                    Street &amp; House Number{" "}
                    <span className="text-ctrl-red">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.streetAddress}
                    onChange={(e) =>
                      handleChange("streetAddress", e.target.value)
                    }
                    onBlur={() => handleBlur("streetAddress")}
                    placeholder="e.g. House #42, Street 310"
                    className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                      touched.streetAddress && errors.streetAddress
                        ? "border-ctrl-red"
                        : "border-border focus:border-ink"
                    }`}
                  />
                  {touched.streetAddress && errors.streetAddress && (
                    <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                      {errors.streetAddress}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                  Nearby Landmark{" "}
                  <span className="text-ink-soft text-[10px] lowercase">
                    (optional)
                  </span>
                </label>
                <input
                  type="text"
                  value={formData.landmark || ""}
                  onChange={(e) => handleChange("landmark", e.target.value)}
                  placeholder="e.g. Near Brown Coffee BKK57"
                  className="w-full border border-border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:border-ink focus:outline-none font-mono"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-mono font-bold text-paper">
                  3
                </span>
                <h2 className="type-label text-xs uppercase tracking-widest text-ink font-semibold">
                  Delivery Method
                </h2>
              </div>

              <div className="space-y-3">
                {formData.cityProvince === "Phnom Penh" ? (
                  <>
                    <label
                      className={`flex items-center justify-between p-3.5 border transition-all cursor-pointer ${
                        activeShippingMethod === "phnom_penh_express"
                          ? "border-ink bg-canvas shadow-xs"
                          : "border-border bg-paper hover:border-ink/50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="shippingMethod"
                          value="phnom_penh_express"
                          checked={activeShippingMethod === "phnom_penh_express"}
                          onChange={() =>
                            handleChange("shippingMethod", "phnom_penh_express")
                          }
                          className="accent-ink"
                        />
                        <div>
                          <span className="text-xs font-semibold text-ink block">
                            Phnom Penh Express (Same-Day Rider)
                          </span>
                          <span className="text-[11px] text-ink-soft font-mono">
                            Delivered in 1 to 3 hours via direct courier rider
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <span className="text-xs font-semibold text-ink">
                          {subtotal >= FREE_PP_SHIPPING_THRESHOLD
                            ? "FREE"
                            : "$1.50"}
                        </span>
                        <span className="block text-[10px] text-ink-soft">
                          {subtotal >= FREE_PP_SHIPPING_THRESHOLD
                            ? `(Orders $${FREE_PP_SHIPPING_THRESHOLD}+)`
                            : `≈ ${toKhr(1.5)}`}
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-center justify-between p-3.5 border transition-all cursor-pointer ${
                        activeShippingMethod === "phnom_penh_standard"
                          ? "border-ink bg-canvas shadow-xs"
                          : "border-border bg-paper hover:border-ink/50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="shippingMethod"
                          value="phnom_penh_standard"
                          checked={
                            activeShippingMethod === "phnom_penh_standard"
                          }
                          onChange={() =>
                            handleChange(
                              "shippingMethod",
                              "phnom_penh_standard"
                            )
                          }
                          className="accent-ink"
                        />
                        <div>
                          <span className="text-xs font-semibold text-ink block">
                            Phnom Penh Standard (Next Day)
                          </span>
                          <span className="text-[11px] text-ink-soft font-mono">
                            Scheduled delivery next afternoon
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <span className="text-xs font-semibold text-ink">
                          {subtotal >= FREE_PP_SHIPPING_THRESHOLD
                            ? "FREE"
                            : "$1.00"}
                        </span>
                        <span className="block text-[10px] text-ink-soft">
                          {subtotal >= FREE_PP_SHIPPING_THRESHOLD
                            ? `(Orders $${FREE_PP_SHIPPING_THRESHOLD}+)`
                            : `≈ ${toKhr(1.0)}`}
                        </span>
                      </div>
                    </label>
                  </>
                ) : (
                  <label className="flex items-center justify-between p-3.5 border border-ink bg-canvas shadow-xs cursor-pointer">
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="shippingMethod"
                        value="provincial"
                        checked
                        readOnly
                        className="accent-ink"
                      />
                      <div>
                        <span className="text-xs font-semibold text-ink block">
                          Provincial Express Delivery (Virak Buntham / J&amp;T)
                        </span>
                        <span className="text-[11px] text-ink-soft font-mono">
                          Dispatched to {formData.cityProvince} (1-2 days)
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <span className="text-xs font-semibold text-ink">
                        $2.50
                      </span>
                      <span className="block text-[10px] text-ink-soft">
                        ≈ {toKhr(2.5)}
                      </span>
                    </div>
                  </label>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-mono font-bold text-paper">
                  4
                </span>
                <h2 className="type-label text-xs uppercase tracking-widest text-ink font-semibold">
                  Payment Method
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleChange("paymentMethod", "khqr")}
                  className={`p-3 border text-center transition-all cursor-pointer ${
                    formData.paymentMethod === "khqr"
                      ? "border-ink bg-canvas font-semibold text-ink"
                      : "border-border bg-paper text-ink-soft hover:text-ink"
                  }`}
                >
                  <span className="text-xs block font-bold text-ctrl-red">
                    KHQR
                  </span>
                  <span className="text-[9px] font-mono text-ink-soft">
                    ABA / Bakong / Wing
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleChange("paymentMethod", "cod")}
                  className={`p-3 border text-center transition-all cursor-pointer ${
                    formData.paymentMethod === "cod"
                      ? "border-ink bg-canvas font-semibold text-ink"
                      : "border-border bg-paper text-ink-soft hover:text-ink"
                  }`}
                >
                  <span className="text-xs block">Cash On Delivery</span>
                  <span className="text-[9px] font-mono text-ink-soft">
                    Pay Driver ($ or ៛)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleChange("paymentMethod", "card")}
                  className={`p-3 border text-center transition-all cursor-pointer ${
                    formData.paymentMethod === "card"
                      ? "border-ink bg-canvas font-semibold text-ink"
                      : "border-border bg-paper text-ink-soft hover:text-ink"
                  }`}
                >
                  <span className="text-xs block">Debit / Credit</span>
                  <span className="text-[9px] font-mono text-ink-soft">
                    Visa / Mastercard
                  </span>
                </button>
              </div>

              {formData.paymentMethod === "khqr" && (
                <div className="border border-border bg-paper p-4 space-y-2 text-xs font-mono text-ink-soft">
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="inline-block bg-[#E1232E] text-white font-bold text-[10px] px-2 py-0.5 rounded-xs">
                        KHQR
                      </span>
                      <span className="text-xs font-semibold text-ink font-sans">
                        National Bank of Cambodia Bakong
                      </span>
                    </div>
                    <span className="font-bold text-ink">
                      ${totals.total.toFixed(2)} USD
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    A live EMVCo Bakong KHQR code for{" "}
                    <strong className="text-ink">
                      ${totals.total.toFixed(2)} USD
                    </strong>{" "}
                    will be generated immediately after you submit your order.
                  </p>
                </div>
              )}

              {formData.paymentMethod === "cod" && (
                <div className="border border-border bg-paper p-4 text-xs font-mono text-ink-soft space-y-2">
                  <p className="text-ink font-semibold">
                    Pay upon parcel arrival:
                  </p>
                  <p>
                    Please prepare{" "}
                    <strong className="text-ink font-bold">
                      ${totals.total.toFixed(2)} USD
                    </strong>{" "}
                    or{" "}
                    <strong className="text-ink font-bold">
                      {toKhr(totals.total)}
                    </strong>{" "}
                    for the delivery driver.
                  </p>
                </div>
              )}

              {formData.paymentMethod === "card" && (
                <div className="border border-border bg-canvas p-4 space-y-3">
                  <div id="field-cardNumber">
                    <label className="type-label block text-[11px] uppercase tracking-wider text-ink mb-1">
                      Card Number
                    </label>
                    <input
                      type="text"
                      value={formData.cardNumber}
                      onChange={(e) =>
                        handleChange("cardNumber", e.target.value)
                      }
                      onBlur={() => handleBlur("cardNumber")}
                      placeholder="4242 4242 4242 4242"
                      className={`w-full border bg-paper px-3 py-2 text-xs text-ink font-mono focus:outline-none ${
                        touched.cardNumber && errors.cardNumber
                          ? "border-ctrl-red"
                          : "border-border focus:border-ink"
                      }`}
                    />
                    {touched.cardNumber && errors.cardNumber && (
                      <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                        {errors.cardNumber}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div id="field-cardExpiry">
                      <label className="type-label block text-[11px] uppercase tracking-wider text-ink mb-1">
                        Expiry (MM/YY)
                      </label>
                      <input
                        type="text"
                        value={formData.cardExpiry}
                        onChange={(e) =>
                          handleChange("cardExpiry", e.target.value)
                        }
                        onBlur={() => handleBlur("cardExpiry")}
                        placeholder="12/28"
                        className={`w-full border bg-paper px-3 py-2 text-xs text-ink font-mono focus:outline-none ${
                          touched.cardExpiry && errors.cardExpiry
                            ? "border-ctrl-red"
                            : "border-border focus:border-ink"
                        }`}
                      />
                      {touched.cardExpiry && errors.cardExpiry && (
                        <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                          {errors.cardExpiry}
                        </p>
                      )}
                    </div>
                    <div id="field-cardCvc">
                      <label className="type-label block text-[11px] uppercase tracking-wider text-ink mb-1">
                        CVC
                      </label>
                      <input
                        type="text"
                        value={formData.cardCvc}
                        onChange={(e) =>
                          handleChange("cardCvc", e.target.value)
                        }
                        onBlur={() => handleBlur("cardCvc")}
                        placeholder="888"
                        className={`w-full border bg-paper px-3 py-2 text-xs text-ink font-mono focus:outline-none ${
                          touched.cardCvc && errors.cardCvc
                            ? "border-ctrl-red"
                            : "border-border focus:border-ink"
                        }`}
                      />
                      {touched.cardCvc && errors.cardCvc && (
                        <p className="mt-1 text-[11px] text-ctrl-red font-mono">
                          {errors.cardCvc}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                Special Delivery Notes{" "}
                <span className="text-ink-soft text-[10px] lowercase">
                  (optional)
                </span>
              </label>
              <textarea
                value={formData.orderNotes || ""}
                onChange={(e) => handleChange("orderNotes", e.target.value)}
                rows={2}
                placeholder="e.g. Call before coming, leave with building security guard."
                className="w-full border border-border bg-paper px-3.5 py-2 text-xs text-ink placeholder:text-ink-soft/40 focus:border-ink focus:outline-none font-mono"
              />
            </div>

            <div className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4">
              <Link
                href="/cart"
                className="type-label inline-flex items-center gap-1.5 text-xs text-ink hover:text-ctrl-red transition-colors underline underline-offset-4"
              >
                &larr; Return to Shopping Bag
              </Link>

              <button
                type="submit"
                disabled={isPending || isSubmitting}
                className="type-label w-full sm:w-auto bg-ink px-8 py-3.5 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-all shadow-sm cursor-pointer font-semibold disabled:opacity-50"
              >
                {isPending || isSubmitting
                  ? "Creating Order..."
                  : formData.paymentMethod === "khqr"
                    ? `Generate KHQR - $${totals.total.toFixed(2)} USD`
                    : `Confirm Order - $${totals.total.toFixed(2)} USD`}
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5">
          <div className="sticky top-24 border border-border bg-paper p-6 shadow-sm space-y-5">
            <div className="border-b border-border pb-3 flex justify-between items-baseline">
              <h3 className="type-display text-lg text-ink font-medium">
                Order Summary
              </h3>
              <span className="font-mono text-xs text-ink-soft">
                {itemCount} items
              </span>
            </div>

            <div className="divide-y divide-border/60 max-h-64 overflow-y-auto pr-1">
              {items.map((item) => (
                <div
                  key={getCartLineKey(item.productId, item.size)}
                  className="py-2.5 flex justify-between items-center text-xs"
                >
                  <div>
                    <h4 className="font-medium text-ink line-clamp-1">
                      {item.title}
                    </h4>
                    <span className="text-[11px] font-mono text-ink-soft">
                      {item.size ? `Size: ${item.size} · ` : ""}Qty: {item.quantity} × ${item.price.toFixed(2)}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-ink">
                    ${(item.price * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-border pt-4 font-mono text-xs">
              <div className="flex justify-between text-ink-soft">
                <span>Subtotal</span>
                <span className="text-ink">${totals.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>VAT (Included)</span>
                <span className="text-ink">${totals.tax.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>Delivery</span>
                <span className="text-ink">
                  {totals.shippingCost === 0
                    ? "FREE"
                    : `$${totals.shippingCost.toFixed(2)}`}
                </span>
              </div>
              <div className="border-t-2 border-ink pt-3 flex justify-between items-baseline">
                <div>
                  <span className="font-sans text-xs uppercase tracking-wider font-bold text-ink block">
                    Total Due
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    ≈ {toKhr(totals.total)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="type-display text-2xl font-bold text-ink">
                    ${totals.total.toFixed(2)}
                  </span>
                  <span className="block text-[10px] font-mono text-ink-soft">
                    USD
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

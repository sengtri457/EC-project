"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { getCartLineKey } from "@/lib/cartKey";
import { useAuth, SAMPLE_CHECKOUT_ADDRESSES } from "@/context/AuthContext";
import type { CartValidationItem, CheckoutConfig, ShippingMethod } from "@/types";
import {
  buildValidationMap,
  detectPriceChanges,
  formatCartValidationIssue,
  getCartValidationSignature,
  type PriceChangeRecord,
} from "@/lib/cartValidation";
import {
  validateCustomer,
  type ValidationErrors,
  type CheckoutFormState,
} from "@/lib/validation";
import {
  ApiError,
  createOrder,
  getCheckoutConfig,
  validateCart,
} from "@/lib/api";
import {
  CAMBODIA_PROVINCES,
  PHNOM_PENH_KHANS,
  formatCambodiaSubLocation,
  isPhnomPenh,
  toKhr,
} from "@/lib/cambodiaLocations";
import {
  calculateOrderTotals,
  FREE_PP_SHIPPING_THRESHOLD,
} from "@/lib/pricing";
import OrderStepper from "@/components/OrderStepper";

export default function CheckoutPage() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    isLoaded,
    selectedItems: items,
    selectedItemCount: itemCount,
    selectedSubtotal: subtotal,
    removeSelectedItems,
    syncValidation,
    updateQty,
    removeItem,
  } = useCart();
  const { user, isLoaded: isAuthLoaded } = useAuth();
  const prefilledRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const generateIdempotencyKey = () => {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return `ord-${crypto.randomUUID()}`;
    }
    return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  };

  const [validationAttempt, setValidationAttempt] = useState(0);
  const [validationState, setValidationState] = useState<{
    signature: string;
    attempt: number;
    map: Record<string, CartValidationItem>;
    error: string | null;
  }>({
    signature: "",
    attempt: 0,
    map: {},
    error: null,
  });
  const [priceChanges, setPriceChanges] = useState<
    Record<string, PriceChangeRecord>
  >({});

  const latestItemsRef = useRef(items);
  useEffect(() => {
    latestItemsRef.current = items;
  }, [items]);

  const selectedSignature = getCartValidationSignature(items);

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [selectedSignature]);

  useEffect(() => {
    if (!isLoaded || isSubmitted || !selectedSignature) {
      return;
    }

    let cancelled = false;
    const snapshot = latestItemsRef.current;
    const payload = snapshot.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      size: item.size,
    }));

    validateCart(payload)
      .then((res) => {
        if (cancelled) return;
        const nextMap = buildValidationMap(res.items);
        setPriceChanges((prev) => detectPriceChanges(snapshot, nextMap, prev));
        syncValidation(res.items);
        setValidationState({
          signature: selectedSignature,
          attempt: validationAttempt,
          map: nextMap,
          error: null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setValidationState({
          signature: selectedSignature,
          attempt: validationAttempt,
          map: {},
          error:
            err instanceof Error
              ? err.message
              : "Could not verify live stock and prices. Please try again.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    isLoaded,
    isSubmitted,
    selectedSignature,
    validationAttempt,
    syncValidation,
  ]);

  const isValidationCurrent =
    validationState.signature === selectedSignature &&
    validationState.attempt === validationAttempt;
  const isValidating =
    isLoaded && !isSubmitted && items.length > 0 && !isValidationCurrent;
  const validationMap = isValidationCurrent ? validationState.map : {};
  const validationError = isValidationCurrent ? validationState.error : null;

  const inventoryIssues = items
    .map((item) => {
      const validation = validationMap[getCartLineKey(item.productId, item.size)];
      if (!validation || validation.available) return null;
      return {
        item,
        validation,
        message: formatCartValidationIssue(item, validation),
      };
    })
    .filter(
      (
        entry
      ): entry is {
        item: (typeof items)[number];
        validation: CartValidationItem;
        message: string;
      } => entry !== null
    );
  const hasInventoryIssues = inventoryIssues.length > 0;

  const priceNotices = items
    .map((item) => {
      const key = getCartLineKey(item.productId, item.size);
      const change = priceChanges[key];
      if (!change) return null;
      const label = item.size ? `${item.title} (Size ${item.size})` : item.title;
      return `${label}: live price updated from $${change.previousPrice.toFixed(2)} to $${change.livePrice.toFixed(2)}.`;
    })
    .filter((notice): notice is string => notice !== null);

  const [formData, setFormData] = useState<CheckoutFormState>({
    name: "",
    email: "",
    phone: "",
    telegram: "",
    address: "",
    cityProvince: "Phnom Penh",
    khanDistrict: "Boeng Keng Kang (BKK)",
    sangkatCommune: "",
    streetAddress: "",
    landmark: "",
    shippingMethod: "phnom_penh_express",
    paymentMethod: "khqr",
    cardNumber: "",
    cardExpiry: "",
    cardCvc: "",
    orderNotes: "",
  });

  const [khqrCurrency, setKhqrCurrency] = useState<"USD" | "KHR">("USD");
  const [checkoutConfig, setCheckoutConfig] = useState<CheckoutConfig>({
    allowDemoCard: false,
    allowDemoAutofill: false,
    khqrMode: "live",
    allowDemoConfirm: false,
    supportedKhqrCurrencies: ["USD", "KHR"],
  });

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    getCheckoutConfig()
      .then((cfg) => {
        if (!cancelled) {
          setCheckoutConfig(cfg);
        }
      })
      .catch(() => {
        // Keep production-safe defaults when config endpoint is unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSubmitted && isLoaded && items.length === 0) {
      router.replace("/cart");
    }
  }, [isLoaded, items.length, isSubmitted, router]);

  const isPP = isPhnomPenh(formData.cityProvince);
  const activeShippingMethod: ShippingMethod = !isPP
    ? "provincial"
    : formData.shippingMethod || "phnom_penh_express";
  const effectivePaymentMethod =
    !checkoutConfig.allowDemoCard && formData.paymentMethod === "card"
      ? "khqr"
      : formData.paymentMethod || "khqr";

  const totals = calculateOrderTotals(
    subtotal,
    activeShippingMethod,
    formData.cityProvince
  );

  const handleChange = (field: keyof CheckoutFormState, value: string) => {
    idempotencyKeyRef.current = null;
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "cityProvince" && value !== prev.cityProvince) {
        if (!isPhnomPenh(value)) {
          next.shippingMethod = "provincial";
          next.khanDistrict = "";
          next.sangkatCommune = "";
        } else {
          if (prev.shippingMethod === "provincial") {
            next.shippingMethod = "phnom_penh_express";
          }
          next.khanDistrict = PHNOM_PENH_KHANS[0];
          next.sangkatCommune = "";
        }
      }
      return next;
    });
    if (errors[field] || field === "cityProvince") {
      setErrors((prev) => ({
        ...prev,
        [field]: undefined,
        ...(field === "cityProvince" ? { khanDistrict: undefined } : {}),
      }));
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleBlur = (field: keyof CheckoutFormState) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const result = validateCustomer({
      ...formData,
      paymentMethod: effectivePaymentMethod,
    });
    if (result.errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: result.errors[field] }));
    }
  };

  const handleAutofillAccount = () => {
    if (!user) return;
    idempotencyKeyRef.current = null;
    const cityProvince = user.address?.cityProvince || "Phnom Penh";
    const targetIsPP = isPhnomPenh(cityProvince);
    setFormData((prev) => ({
      ...prev,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      telegram: user.telegram || "",
      cityProvince,
      khanDistrict:
        user.address?.khanDistrict || (targetIsPP ? PHNOM_PENH_KHANS[0] : ""),
      sangkatCommune: user.address?.sangkatCommune || "",
      streetAddress:
        user.address?.streetAddress || user.address?.street || "",
      landmark: user.address?.landmark || "",
      shippingMethod: targetIsPP ? "phnom_penh_express" : "provincial",
    }));
    setErrors({});
  };

  useEffect(() => {
    if (!isAuthLoaded || !user || prefilledRef.current) return;
    prefilledRef.current = true;
    const hasSavedCity = Boolean(user.address?.cityProvince);
    const cityProvince = user.address?.cityProvince || "Phnom Penh";
    const targetIsPP = isPhnomPenh(cityProvince);
    setFormData((prev) => ({
      ...prev,
      name: prev.name || user.name,
      email: prev.email || user.email,
      phone: prev.phone || user.phone || "",
      telegram: prev.telegram || user.telegram || "",
      cityProvince: hasSavedCity ? cityProvince : prev.cityProvince,
      khanDistrict:
        user.address?.khanDistrict ||
        (hasSavedCity
          ? targetIsPP
            ? PHNOM_PENH_KHANS[0]
            : ""
          : prev.khanDistrict),
      sangkatCommune: prev.sangkatCommune || user.address?.sangkatCommune || "",
      streetAddress:
        prev.streetAddress ||
        user.address?.streetAddress ||
        user.address?.street ||
        "",
      landmark: prev.landmark || user.address?.landmark || "",
      shippingMethod: hasSavedCity
        ? targetIsPP
          ? "phnom_penh_express"
          : "provincial"
        : prev.shippingMethod,
    }));
  }, [isAuthLoaded, user]);

  const handleApplySampleAddress = (index: number) => {
    const sample = SAMPLE_CHECKOUT_ADDRESSES[index];
    if (!sample) return;
    idempotencyKeyRef.current = null;
    const targetIsPP = isPhnomPenh(sample.cityProvince);
    setFormData((prev) => ({
      ...prev,
      name: sample.name,
      email: sample.email,
      phone: sample.phone,
      telegram: sample.telegram,
      cityProvince: sample.cityProvince,
      khanDistrict: sample.khanDistrict,
      sangkatCommune: sample.sangkatCommune,
      streetAddress: sample.streetAddress,
      landmark: sample.landmark,
      shippingMethod: targetIsPP ? "phnom_penh_express" : "provincial",
    }));
    setErrors({});
  };

  const buildInvoiceHref = (orderId: string, token?: string) =>
    token
      ? `/invoice/${orderId}?token=${encodeURIComponent(token)}`
      : `/invoice/${orderId}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (validationError) {
      setSubmitError(
        "Unable to verify live stock right now. Please retry verification before placing your order."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (hasInventoryIssues) {
      setSubmitError(
        "Please resolve the inventory issues highlighted above before placing your order."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const allTouched: Record<string, boolean> = {
      name: true,
      email: true,
      phone: true,
      telegram: true,
      cityProvince: true,
      streetAddress: true,
      orderNotes: true,
    };
    if (isPP) {
      allTouched.khanDistrict = true;
    }
    if (effectivePaymentMethod === "card") {
      allTouched.cardNumber = true;
      allTouched.cardExpiry = true;
      allTouched.cardCvc = true;
    }
    setTouched(allTouched);

    const validation = validateCustomer({
      ...formData,
      paymentMethod: effectivePaymentMethod,
    });
    if (!validation.isValid) {
      setErrors(validation.errors);
      setSubmitError("Please fix the highlighted fields below before placing your order.");
      const firstErrorKey = Object.keys(validation.errors)[0];
      const elem = document.getElementById(`field-${firstErrorKey}`);
      if (elem) elem.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const subLocation = formatCambodiaSubLocation(
      formData.cityProvince,
      formData.sangkatCommune,
      formData.khanDistrict
    );
    const fullAddressString = [
      formData.streetAddress?.trim(),
      subLocation || null,
      formData.cityProvince,
      formData.landmark?.trim() ? `(Landmark: ${formData.landmark.trim()})` : null,
      "Cambodia",
    ]
      .filter(Boolean)
      .join(", ");

    setIsSubmitting(true);
    try {
      const itemsPayload = items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        size: item.size,
      }));

      let freshValidation;
      try {
        freshValidation = await validateCart(itemsPayload);
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : "Could not verify live stock and prices before submitting. Please try again.";
        setValidationState({
          signature: selectedSignature,
          attempt: validationAttempt,
          map: {},
          error: message,
        });
        setSubmitError(message);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const freshMap = buildValidationMap(freshValidation.items);
      const freshPriceChanges = detectPriceChanges(items, freshMap, priceChanges);
      const priceJustChanged = items.some((item) => {
        const entry = freshMap[getCartLineKey(item.productId, item.size)];
        return (
          entry?.livePrice !== null &&
          entry?.livePrice !== undefined &&
          Math.abs(entry.livePrice - item.price) > 0.009
        );
      });

      syncValidation(freshValidation.items);
      setPriceChanges(freshPriceChanges);
      setValidationState({
        signature: selectedSignature,
        attempt: validationAttempt,
        map: freshMap,
        error: null,
      });

      const hasFreshIssue =
        freshValidation.hasIssues ||
        items.some((item) => {
          const entry = freshMap[getCartLineKey(item.productId, item.size)];
          return !entry || !entry.available;
        });

      if (hasFreshIssue) {
        setSubmitError(
          "Some items in your bag are no longer available in the requested quantity. Review the inventory notice above before placing your order."
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (priceJustChanged) {
        setSubmitError(
          "Item prices were updated to live store pricing. Review the updated total and submit again to confirm your order."
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = generateIdempotencyKey();
      }
      const response = await createOrder(
        {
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
            paymentMethod: effectivePaymentMethod,
            orderNotes: formData.orderNotes?.trim() || undefined,
          },
          items: itemsPayload,
          currency: effectivePaymentMethod === "khqr" ? khqrCurrency : "USD",
        },
        idempotencyKeyRef.current
      );

      idempotencyKeyRef.current = null;
      setIsSubmitted(true);
      removeSelectedItems();
      startTransition(() => {
        router.replace(buildInvoiceHref(response.order.id, response.receiptToken));
      });
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        idempotencyKeyRef.current = null;
      }
      const message =
        err instanceof ApiError
          ? err.message
          : "Unable to place your order right now. Please try again.";
      setSubmitError(message);

      const knownFields = new Set([
        "name",
        "email",
        "phone",
        "telegram",
        "cityProvince",
        "khanDistrict",
        "sangkatCommune",
        "streetAddress",
        "landmark",
        "orderNotes",
        "paymentMethod",
        "cardNumber",
        "cardExpiry",
        "cardCvc",
      ]);
      if (err instanceof ApiError && err.field && knownFields.has(err.field)) {
        const key = err.field as keyof ValidationErrors;
        setTouched((prev) => ({ ...prev, [key]: true }));
        setErrors((prev) => ({ ...prev, [key]: message }));
        const elem = document.getElementById(`field-${key}`);
        if (elem) {
          elem.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isLoaded || (items.length === 0 && !isSubmitted)) {
    return (
      <div
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8"
        role="status"
        aria-label="Loading checkout"
      >
        <div className="mx-auto h-10 w-72 max-w-full animate-pulse border border-border bg-surface" />
        <div className="border-b-2 border-border pb-4 space-y-2">
          <div className="h-3 w-24 animate-pulse bg-surface" />
          <div className="h-8 w-72 max-w-full animate-pulse bg-surface" />
        </div>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="border border-border bg-paper p-5 space-y-4"
              >
                <div className="h-4 w-48 animate-pulse bg-surface" />
                <div className="h-10 w-full animate-pulse bg-surface" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="h-10 w-full animate-pulse bg-surface" />
                  <div className="h-10 w-full animate-pulse bg-surface" />
                </div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-5">
            <div className="border border-border bg-paper p-6 space-y-4">
              <div className="h-5 w-36 animate-pulse bg-surface" />
              <div className="h-14 w-full animate-pulse bg-surface" />
              <div className="h-14 w-full animate-pulse bg-surface" />
              <div className="h-4 w-full animate-pulse bg-surface" />
              <div className="h-4 w-3/4 animate-pulse bg-surface" />
              <div className="h-10 w-full animate-pulse bg-surface" />
            </div>
          </div>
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

      {validationError && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 p-4 text-xs font-mono text-ink flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="font-bold uppercase tracking-wider text-ctrl-red">
              Unable to Verify Live Stock and Prices
            </p>
            <p className="text-ink">{validationError}</p>
            <p className="text-[11px] text-ink-soft">
              Order placement is paused until live inventory verification succeeds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setValidationAttempt((n) => n + 1)}
              className="min-h-[44px] border border-ctrl-red bg-paper px-4 py-2 text-xs font-mono font-semibold text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              Retry Verification
            </button>
            <Link
              href="/cart"
              className="inline-flex min-h-[44px] items-center border border-ink bg-paper px-4 py-2 text-xs font-mono text-ink hover:bg-canvas transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
            >
              Return to Shopping Bag
            </Link>
          </div>
        </div>
      )}

      {hasInventoryIssues && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 p-4 text-xs font-mono text-ink space-y-3"
        >
          <div className="space-y-1">
            <p className="font-bold uppercase tracking-wider text-ctrl-red">
              Inventory Update Required
            </p>
            <p className="text-[11px] text-ink-soft">
              Adjust quantities or remove unavailable items before placing your order.
            </p>
          </div>
          <ul className="space-y-2">
            {inventoryIssues.map(({ item, validation, message }) => {
              const key = getCartLineKey(item.productId, item.size);
              return (
                <li
                  key={key}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border border-ctrl-red/30 bg-paper px-3 py-2"
                >
                  <span className="text-ink">{message}</span>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {validation.reason === "insufficient_stock" &&
                      validation.availableStock > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQty(
                              item.productId,
                              validation.availableStock,
                              validation.availableStock,
                              item.size
                            )
                          }
                          className="min-h-[36px] border border-ctrl-red px-2.5 py-1 text-[11px] font-mono text-ctrl-red hover:bg-ctrl-red hover:text-paper transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                        >
                          Update to {validation.availableStock}
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => removeItem(item.productId, item.size)}
                      className="min-h-[36px] border border-border-strong px-2.5 py-1 text-[11px] font-mono text-ink hover:border-ctrl-red hover:text-ctrl-red transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Link
            href="/cart"
            className="inline-flex min-h-[44px] items-center border border-ink bg-paper px-4 py-2 text-xs font-mono font-semibold text-ink hover:bg-canvas transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
          >
            Return to Shopping Bag to Adjust
          </Link>
        </div>
      )}

      {priceNotices.length > 0 && (
        <div
          role="status"
          className="mb-6 border border-border-strong bg-canvas px-4 py-3 text-xs font-mono text-ink space-y-1"
        >
          <p className="font-bold uppercase tracking-wider text-ink">
            Live Prices Updated
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-ink-soft">
            {priceNotices.map((notice) => (
              <li key={notice}>{notice}</li>
            ))}
          </ul>
          <p className="text-[11px] text-ink-soft">
            Displayed totals now match live store pricing.
          </p>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="mb-6 border border-ctrl-red/40 bg-ctrl-red/10 px-4 py-3 text-xs font-mono text-ctrl-red"
        >
          {submitError}
        </div>
      )}

      {(user || checkoutConfig.allowDemoAutofill) ? (
        <div className="mb-8 border border-border bg-paper p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
          <div className="text-xs flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">
              Cambodia Express Autofill:
            </span>
            <span className="text-ink-soft font-mono">
              {user
                ? `Signed in as ${user.name}`
                : "Pre-fill a sample Cambodia address"}
            </span>
            {checkoutConfig.allowDemoAutofill && !user && (
              <span className="border border-border-strong bg-canvas px-1.5 py-0.5 text-[10px] font-mono uppercase text-ink-soft">
                Demo
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user && (
              <button
                type="button"
                onClick={handleAutofillAccount}
                className="min-h-[44px] border border-ink bg-canvas px-3 py-1.5 text-[11px] font-mono text-ink hover:bg-paper transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                Fill from Saved Profile
              </button>
            )}
            {checkoutConfig.allowDemoAutofill && (
              <>
                <button
                  type="button"
                  onClick={() => handleApplySampleAddress(0)}
                  className="min-h-[44px] border border-border bg-canvas px-3 py-1.5 text-[11px] font-mono text-ink hover:border-ink hover:bg-paper transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  Sample: Phnom Penh (BKK1)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplySampleAddress(1)}
                  className="min-h-[44px] border border-border bg-canvas px-3 py-1.5 text-[11px] font-mono text-ink hover:border-ink hover:bg-paper transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
                >
                  Sample: Siem Reap (Wat Bo)
                </button>
              </>
            )}
            {!user && (
              <Link
                href="/login?redirect=/checkout"
                className="inline-flex min-h-[44px] items-center text-[11px] font-mono text-ink-soft hover:text-ink underline ml-1"
              >
                Sign In &rarr;
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="mb-8 flex justify-end">
          <Link
            href="/login?redirect=/checkout"
            className="inline-flex min-h-[44px] items-center text-xs font-mono text-ink-soft hover:text-ink underline"
          >
            Have an account? Sign in for saved address &rarr;
          </Link>
        </div>
      )}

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

                <div id="field-telegram">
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
                    onBlur={() => handleBlur("telegram")}
                    placeholder="e.g. @sopheachan"
                    className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                      touched.telegram && errors.telegram
                        ? "border-ctrl-red"
                        : "border-border focus:border-ink"
                    }`}
                  />
                  {touched.telegram && errors.telegram && (
                    <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
                      {errors.telegram}
                    </p>
                  )}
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
                    onBlur={() => handleBlur("cityProvince")}
                    className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink focus:outline-none font-mono ${
                      touched.cityProvince && errors.cityProvince
                        ? "border-ctrl-red"
                        : "border-border focus:border-ink"
                    }`}
                  >
                    {CAMBODIA_PROVINCES.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                  {touched.cityProvince && errors.cityProvince && (
                    <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
                      {errors.cityProvince}
                    </p>
                  )}
                </div>

                {isPP ? (
                  <div id="field-khanDistrict">
                    <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                      Khan / District <span className="text-ctrl-red">*</span>
                    </label>
                    <select
                      value={formData.khanDistrict}
                      onChange={(e) =>
                        handleChange("khanDistrict", e.target.value)
                      }
                      onBlur={() => handleBlur("khanDistrict")}
                      className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink focus:outline-none font-mono ${
                        touched.khanDistrict && errors.khanDistrict
                          ? "border-ctrl-red"
                          : "border-border focus:border-ink"
                      }`}
                    >
                      {PHNOM_PENH_KHANS.map((khan) => (
                        <option key={khan} value={khan}>
                          {khan}
                        </option>
                      ))}
                    </select>
                    {touched.khanDistrict && errors.khanDistrict && (
                      <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
                        {errors.khanDistrict}
                      </p>
                    )}
                  </div>
                ) : (
                  <div id="field-khanDistrict">
                    <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                      District / Krong
                    </label>
                    <input
                      type="text"
                      value={formData.khanDistrict || ""}
                      onChange={(e) =>
                        handleChange("khanDistrict", e.target.value)
                      }
                      onBlur={() => handleBlur("khanDistrict")}
                      placeholder="e.g. Krong Siem Reap"
                      className={`w-full border bg-paper px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                        touched.khanDistrict && errors.khanDistrict
                          ? "border-ctrl-red"
                          : "border-border focus:border-ink"
                      }`}
                    />
                    {touched.khanDistrict && errors.khanDistrict && (
                      <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
                        {errors.khanDistrict}
                      </p>
                    )}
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
                {isPP ? (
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

            <div id="field-paymentMethod" className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-mono font-bold text-paper">
                  4
                </span>
                <h2 className="type-label text-xs uppercase tracking-widest text-ink font-semibold">
                  Payment Method
                </h2>
              </div>

              <div
                className={`grid gap-2 ${
                  checkoutConfig.allowDemoCard ? "grid-cols-3" : "grid-cols-2"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleChange("paymentMethod", "khqr")}
                  className={`min-h-[44px] p-3 border text-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red ${
                    effectivePaymentMethod === "khqr"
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
                  className={`min-h-[44px] p-3 border text-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red ${
                    effectivePaymentMethod === "cod"
                      ? "border-ink bg-canvas font-semibold text-ink"
                      : "border-border bg-paper text-ink-soft hover:text-ink"
                  }`}
                >
                  <span className="text-xs block">Cash On Delivery</span>
                  <span className="text-[9px] font-mono text-ink-soft">
                    Pay Driver ($ or ៛)
                  </span>
                </button>

                {checkoutConfig.allowDemoCard && (
                  <button
                    type="button"
                    onClick={() => handleChange("paymentMethod", "card")}
                    className={`min-h-[44px] p-3 border text-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red ${
                      effectivePaymentMethod === "card"
                        ? "border-ink bg-canvas font-semibold text-ink"
                        : "border-border bg-paper text-ink-soft hover:text-ink"
                    }`}
                  >
                    <span className="text-xs block">
                      Card (Demo)
                    </span>
                    <span className="text-[9px] font-mono text-ink-soft">
                      Test Mode Only
                    </span>
                  </button>
                )}
              </div>

              {errors.paymentMethod && (
                <p role="alert" className="text-[11px] text-ctrl-red font-mono">
                  {errors.paymentMethod}
                </p>
              )}

              {effectivePaymentMethod === "khqr" && (
                <div className="border border-border bg-paper p-4 space-y-3 text-xs font-mono text-ink-soft">
                  <div className="flex items-center justify-between border-b border-border pb-2.5 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-block bg-[#E1232E] text-white font-bold text-[10px] px-2 py-0.5 rounded-xs">
                        KHQR
                      </span>
                      <span className="text-xs font-semibold text-ink font-sans">
                        National Bank of Cambodia Bakong
                      </span>
                    </div>
                    <span className="font-bold text-ink">
                      {khqrCurrency === "KHR"
                        ? `${totals.totalKhr.toLocaleString("en-US")} ៛`
                        : `$${totals.total.toFixed(2)} USD`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-ink">
                      KHQR Currency:
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Select KHQR currency"
                      className="flex gap-2"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={khqrCurrency === "USD"}
                        onClick={() => {
                          idempotencyKeyRef.current = null;
                          setKhqrCurrency("USD");
                        }}
                        className={`min-h-[44px] border px-3 py-1.5 text-[11px] font-mono transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red ${
                          khqrCurrency === "USD"
                            ? "border-ink bg-ink text-paper font-semibold"
                            : "border-border bg-canvas text-ink hover:border-ink"
                        }`}
                      >
                        USD (${totals.total.toFixed(2)})
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={khqrCurrency === "KHR"}
                        onClick={() => {
                          idempotencyKeyRef.current = null;
                          setKhqrCurrency("KHR");
                        }}
                        className={`min-h-[44px] border px-3 py-1.5 text-[11px] font-mono transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red ${
                          khqrCurrency === "KHR"
                            ? "border-ink bg-ink text-paper font-semibold"
                            : "border-border bg-canvas text-ink hover:border-ink"
                        }`}
                      >
                        KHR ({totals.totalKhr.toLocaleString("en-US")} ៛)
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] leading-relaxed">
                    A live EMVCo Bakong KHQR code for{" "}
                    <strong className="text-ink">
                      {khqrCurrency === "KHR"
                        ? `${totals.totalKhr.toLocaleString("en-US")} KHR`
                        : `$${totals.total.toFixed(2)} USD`}
                    </strong>{" "}
                    will be generated immediately after you submit your order.
                  </p>
                </div>
              )}

              {effectivePaymentMethod === "cod" && (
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

              {checkoutConfig.allowDemoCard && effectivePaymentMethod === "card" && (
                <div className="border border-border bg-canvas p-4 space-y-3">
                  <p className="text-[11px] font-mono text-ink-soft">
                    Demo card mode only. Do not enter real card details.
                  </p>
                  <div id="field-cardNumber">
                    <label className="type-label block text-[11px] uppercase tracking-wider text-ink mb-1">
                      Card Number
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formData.cardNumber}
                      onChange={(e) =>
                        handleChange("cardNumber", e.target.value)
                      }
                      onBlur={() => handleBlur("cardNumber")}
                      placeholder="16 digits"
                      className={`w-full border bg-paper px-3 py-2 text-xs text-ink font-mono focus:outline-none ${
                        touched.cardNumber && errors.cardNumber
                          ? "border-ctrl-red"
                          : "border-border focus:border-ink"
                      }`}
                    />
                    {touched.cardNumber && errors.cardNumber && (
                      <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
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
                        inputMode="numeric"
                        value={formData.cardExpiry}
                        onChange={(e) =>
                          handleChange("cardExpiry", e.target.value)
                        }
                        onBlur={() => handleBlur("cardExpiry")}
                        placeholder="MM/YY"
                        className={`w-full border bg-paper px-3 py-2 text-xs text-ink font-mono focus:outline-none ${
                          touched.cardExpiry && errors.cardExpiry
                            ? "border-ctrl-red"
                            : "border-border focus:border-ink"
                        }`}
                      />
                      {touched.cardExpiry && errors.cardExpiry && (
                        <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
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
                        inputMode="numeric"
                        value={formData.cardCvc}
                        onChange={(e) =>
                          handleChange("cardCvc", e.target.value)
                        }
                        onBlur={() => handleBlur("cardCvc")}
                        placeholder="3 or 4 digits"
                        className={`w-full border bg-paper px-3 py-2 text-xs text-ink font-mono focus:outline-none ${
                          touched.cardCvc && errors.cardCvc
                            ? "border-ctrl-red"
                            : "border-border focus:border-ink"
                        }`}
                      />
                      {touched.cardCvc && errors.cardCvc && (
                        <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
                          {errors.cardCvc}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div id="field-orderNotes">
              <label className="type-label block text-xs uppercase tracking-wider text-ink mb-1">
                Special Delivery Notes{" "}
                <span className="text-ink-soft text-[10px] lowercase">
                  (optional)
                </span>
              </label>
              <textarea
                value={formData.orderNotes || ""}
                onChange={(e) => handleChange("orderNotes", e.target.value)}
                onBlur={() => handleBlur("orderNotes")}
                rows={2}
                placeholder="e.g. Call before coming, leave with building security guard."
                className={`w-full border bg-paper px-3.5 py-2 text-xs text-ink placeholder:text-ink-soft/40 focus:outline-none font-mono ${
                  touched.orderNotes && errors.orderNotes
                    ? "border-ctrl-red"
                    : "border-border focus:border-ink"
                }`}
              />
              {touched.orderNotes && errors.orderNotes && (
                <p role="alert" className="mt-1 text-[11px] text-ctrl-red font-mono">
                  {errors.orderNotes}
                </p>
              )}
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
                disabled={
                  isPending ||
                  isSubmitting ||
                  isValidating ||
                  Boolean(validationError) ||
                  hasInventoryIssues
                }
                className="type-label min-h-[44px] w-full sm:w-auto bg-ink px-8 py-3.5 text-xs uppercase tracking-widest text-paper hover:bg-ink-soft transition-all shadow-sm cursor-pointer font-semibold disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctrl-red"
              >
                {isValidating
                  ? "Checking Live Stock..."
                  : hasInventoryIssues
                    ? "Resolve Inventory Issues"
                    : validationError
                      ? "Retry Stock Check to Order"
                      : isPending || isSubmitting
                        ? "Creating Order..."
                        : effectivePaymentMethod === "khqr"
                          ? khqrCurrency === "KHR"
                            ? `Generate KHQR - ${totals.totalKhr.toLocaleString("en-US")} KHR`
                            : `Generate KHQR - $${totals.total.toFixed(2)} USD`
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
                {isValidating ? "Checking live stock..." : `${itemCount} items`}
              </span>
            </div>

            <div className="divide-y divide-border/60 max-h-64 overflow-y-auto pr-1">
              {items.map((item) => {
                const lineKey = getCartLineKey(item.productId, item.size);
                const validation = validationMap[lineKey];
                const change = priceChanges[lineKey];
                const badgeLabel =
                  validation && !validation.available
                    ? validation.reason === "insufficient_stock"
                      ? validation.availableStock <= 0
                        ? "Out of stock"
                        : `Only ${validation.availableStock} left`
                      : validation.reason === "invalid_size"
                        ? "Size unavailable"
                        : "Unavailable"
                    : null;

                return (
                  <div
                    key={lineKey}
                    className="py-2.5 flex justify-between items-center text-xs gap-3"
                  >
                    <div className="min-w-0">
                      <h4 className="font-medium text-ink line-clamp-1">
                        {item.title}
                      </h4>
                      <span className="text-[11px] font-mono text-ink-soft">
                        {item.size ? `Size: ${item.size} · ` : ""}Qty: {item.quantity} ×{" "}
                        {change && (
                          <span className="line-through text-ink-soft/70 mr-1">
                            ${change.previousPrice.toFixed(2)}
                          </span>
                        )}
                        ${item.price.toFixed(2)}
                      </span>
                      {badgeLabel && (
                        <span className="mt-1 inline-block border border-ctrl-red/40 bg-ctrl-red/10 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-ctrl-red">
                          {badgeLabel}
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-semibold text-ink shrink-0">
                      ${(item.price * item.quantity).toFixed(2)}
                    </span>
                  </div>
                );
              })}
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

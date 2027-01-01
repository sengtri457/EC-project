import type { Customer } from "@/types";
import { isPhnomPenh } from "./cambodiaLocations";

export type ValidationErrors = Partial<
  Record<keyof Customer | "cardNumber" | "cardExpiry" | "cardCvc", string>
>;

export interface CheckoutFormState extends Customer {
  cardNumber?: string;
  cardExpiry?: string;
  cardCvc?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_ALLOWED_CHARS_PATTERN = /^\+?[\d\s\-().]+$/;
const SUBSCRIBER_PATTERN = /^[1-9]\d{7,8}$/;
const TELEGRAM_PATTERN = /^@?[A-Za-z0-9_]{3,64}$/;
const MAX_ORDER_NOTES_LENGTH = 500;

export const CAMBODIA_PHONE_ERROR =
  "Enter a valid Cambodia phone number (e.g. 012 345 678 or +855 12 345 678).";

export const TELEGRAM_ERROR =
  "Enter a valid Telegram username (3 to 64 letters, numbers, or underscores).";

export const MIN_PASSWORD_LENGTH = 8;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function isValidTelegram(value: string): boolean {
  return TELEGRAM_PATTERN.test(value.trim());
}

export function getNewPasswordError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return password.trim() ? null : "Password cannot be only spaces.";
}

// Browsers also read a backslash or an embedded tab after "/" as "//host", so let the URL parser decide.
export function getSafeRedirectPath(
  raw: string | null | undefined,
  fallback = "/account"
): string {
  if (!raw || !/^\/(?!\/)/.test(raw)) {
    return fallback;
  }
  const base = "http://internal.invalid";
  try {
    const url = new URL(raw, base);
    return url.origin === base && !url.pathname.startsWith("//")
      ? raw
      : fallback;
  } catch {
    return fallback;
  }
}

export function normalizeCambodiaPhone(
  value: string | null | undefined
): string | null {
  const raw = (value || "").trim();
  if (!raw || !PHONE_ALLOWED_CHARS_PATTERN.test(raw)) {
    return null;
  }

  const digits = raw.replace(/\D/g, "");
  let subscriber: string;
  if (digits.startsWith("00855")) {
    subscriber = digits.slice(5);
    if (subscriber.startsWith("0")) subscriber = subscriber.slice(1);
  } else if (digits.startsWith("855")) {
    subscriber = digits.slice(3);
    if (subscriber.startsWith("0")) subscriber = subscriber.slice(1);
  } else if (digits.startsWith("0")) {
    subscriber = digits.slice(1);
  } else if (digits.length === 8 || digits.length === 9) {
    subscriber = digits;
  } else {
    return null;
  }

  if (!SUBSCRIBER_PATTERN.test(subscriber)) {
    return null;
  }
  return `0${subscriber}`;
}

export function isValidCambodiaPhone(
  value: string | null | undefined
): boolean {
  return normalizeCambodiaPhone(value) !== null;
}

export function isValidLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function isValidCardExpiry(
  expiry: string,
  now: Date = new Date()
): boolean {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry.trim());
  if (!match) {
    return false;
  }
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

export function validateCustomer(
  data: CheckoutFormState,
  now: Date = new Date()
): {
  isValid: boolean;
  errors: ValidationErrors;
} {
  const errors: ValidationErrors = {};

  if (!data.name || data.name.trim().length < 2) {
    errors.name = "Please enter the recipient full name.";
  }

  const rawPhone = (data.phone || "").trim();
  if (!rawPhone) {
    errors.phone = "Phone number is required for courier delivery.";
  } else if (!isValidCambodiaPhone(rawPhone)) {
    errors.phone = CAMBODIA_PHONE_ERROR;
  }

  const cleanEmail = (data.email || "").trim();
  if (!cleanEmail) {
    errors.email = "Email address is required for your order confirmation.";
  } else if (!isValidEmail(cleanEmail)) {
    errors.email = "Please enter a valid email address.";
  }

  const cleanTelegram = (data.telegram || "").trim();
  if (cleanTelegram && !isValidTelegram(cleanTelegram)) {
    errors.telegram = TELEGRAM_ERROR;
  }

  const cleanCity = (data.cityProvince || "").trim();
  if (cleanCity.length < 2) {
    errors.cityProvince = "Please select or enter your City / Province.";
  } else if (cleanCity.length > 80) {
    errors.cityProvince = "City / Province must be 80 characters or fewer.";
  }

  if (!data.streetAddress || data.streetAddress.trim().length < 3) {
    errors.streetAddress =
      "Please enter your street number and house address.";
  }

  if (
    isPhnomPenh(cleanCity) &&
    (!data.khanDistrict || data.khanDistrict.trim().length < 2)
  ) {
    errors.khanDistrict = "Please select your Khan / District in Phnom Penh.";
  }

  if (data.orderNotes && data.orderNotes.trim().length > MAX_ORDER_NOTES_LENGTH) {
    errors.orderNotes = `Delivery notes must be ${MAX_ORDER_NOTES_LENGTH} characters or fewer.`;
  }

  if (data.paymentMethod === "card") {
    const rawCard = (data.cardNumber || "").replace(/[\s-]/g, "");
    if (!isValidLuhn(rawCard)) {
      errors.cardNumber = "Enter a valid card number (13 to 19 digits).";
    }

    const rawExpiry = (data.cardExpiry || "").trim();
    if (!isValidCardExpiry(rawExpiry, now)) {
      errors.cardExpiry = "Enter a valid, non-expired date (MM/YY).";
    }

    const rawCvc = (data.cardCvc || "").trim();
    if (!/^\d{3,4}$/.test(rawCvc)) {
      errors.cardCvc = "CVC must be 3 or 4 digits.";
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

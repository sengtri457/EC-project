import { describe, expect, it } from "vitest";
import {
  isValidCambodiaPhone,
  isValidCardExpiry,
  isValidLuhn,
  normalizeCambodiaPhone,
  validateCustomer,
} from "../validation";

describe("Cambodia phone normalization", () => {
  it("normalizes equivalent Cambodia phone formats identically", () => {
    expect(normalizeCambodiaPhone("012 345 678")).toBe("012345678");
    expect(normalizeCambodiaPhone("+855 12 345 678")).toBe("012345678");
    expect(normalizeCambodiaPhone("85512345678")).toBe("012345678");
    expect(normalizeCambodiaPhone("+855 012 345 678")).toBe("012345678");
    expect(normalizeCambodiaPhone("00855 12 345 678")).toBe("012345678");
    expect(normalizeCambodiaPhone("096 123 4567")).toBe("0961234567");
    expect(normalizeCambodiaPhone("855961234567")).toBe("0961234567");
  });

  it("rejects invalid phone strings", () => {
    for (const bad of ["", "1234", "0123456789012345", "abc12345678", "000000000"]) {
      expect(isValidCambodiaPhone(bad)).toBe(false);
    }
  });
});

describe("validateCustomer", () => {
  const fixedNow = new Date(2026, 11, 31);

  it("rejects empty street address and missing Phnom Penh khan case-insensitively", () => {
    const res = validateCustomer(
      {
        name: "Sophea Chan",
        email: "sophea@example.com",
        phone: "012345678",
        address: "",
        cityProvince: "phnom penh",
        khanDistrict: "",
        streetAddress: "",
        paymentMethod: "khqr",
        shippingMethod: "phnom_penh_express",
      },
      fixedNow
    );
    expect(res.isValid).toBe(false);
    expect(res.errors.streetAddress).toBeTruthy();
    expect(res.errors.khanDistrict).toBeTruthy();
  });

  it("rejects invalid email and short phone number", () => {
    const res = validateCustomer(
      {
        name: "Sophea Chan",
        email: "invalid-email",
        phone: "1234",
        address: "",
        cityProvince: "Phnom Penh",
        khanDistrict: "Daun Penh",
        streetAddress: "House #10, St 19",
        paymentMethod: "khqr",
        shippingMethod: "phnom_penh_express",
      },
      fixedNow
    );
    expect(res.isValid).toBe(false);
    expect(res.errors.email).toBeTruthy();
    expect(res.errors.phone).toBeTruthy();
  });

  it("accepts valid Phnom Penh KHQR and provincial COD checkouts", () => {
    const pp = validateCustomer(
      {
        name: "Sophea Chan",
        email: "sophea@example.com",
        phone: "012 345 678",
        address: "",
        cityProvince: "Phnom Penh",
        khanDistrict: "Boeng Keng Kang (BKK)",
        streetAddress: "House #42, St 310",
        paymentMethod: "khqr",
        shippingMethod: "phnom_penh_express",
      },
      fixedNow
    );
    expect(pp.isValid).toBe(true);

    const provincial = validateCustomer(
      {
        name: "Vireak Lim",
        email: "vireak@example.com",
        phone: "+85512345678",
        address: "",
        cityProvince: "Siem Reap",
        khanDistrict: "",
        streetAddress: "National Road 6",
        paymentMethod: "cod",
        shippingMethod: "provincial",
      },
      fixedNow
    );
    expect(provincial.isValid).toBe(true);
  });

  it("rejects non-digit bullets, Luhn-invalid numbers, invalid/expired dates, and invalid CVCs", () => {
    const base = {
      name: "Sophea Chan",
      email: "sophea@example.com",
      phone: "012345678",
      address: "",
      cityProvince: "Phnom Penh",
      khanDistrict: "Daun Penh",
      streetAddress: "House #10, St 19",
      paymentMethod: "card" as const,
      shippingMethod: "phnom_penh_express" as const,
    };

    const bullets = validateCustomer(
      {
        ...base,
        cardNumber: "4242 •••• •••• 4242",
        cardExpiry: "99/00",
        cardCvc: "12a",
      },
      fixedNow
    );
    expect(bullets.isValid).toBe(false);
    expect(bullets.errors.cardNumber).toBeTruthy();
    expect(bullets.errors.cardExpiry).toBeTruthy();
    expect(bullets.errors.cardCvc).toBeTruthy();

    expect(isValidLuhn("4242424242424242")).toBe(true);
    expect(isValidLuhn("4242424242424243")).toBe(false);
    expect(isValidLuhn("4242abcd42424242")).toBe(false);

    expect(isValidCardExpiry("00/29", fixedNow)).toBe(false);
    expect(isValidCardExpiry("13/29", fixedNow)).toBe(false);
    expect(isValidCardExpiry("01/25", fixedNow)).toBe(false);
    expect(isValidCardExpiry("12/26", fixedNow)).toBe(true);
    expect(isValidCardExpiry("12/28", fixedNow)).toBe(true);

    const validCard = validateCustomer(
      {
        ...base,
        cardNumber: "4242 4242 4242 4242",
        cardExpiry: "12/28",
        cardCvc: "1234",
      },
      fixedNow
    );
    expect(validCard.isValid).toBe(true);
  });

  it("validates telegram username and orderNotes length", () => {
    const res = validateCustomer(
      {
        name: "Sophea Chan",
        email: "sophea@example.com",
        phone: "012345678",
        telegram: "bad handle!",
        address: "",
        cityProvince: "Phnom Penh",
        khanDistrict: "Daun Penh",
        streetAddress: "House #10, St 19",
        paymentMethod: "khqr",
        shippingMethod: "phnom_penh_express",
        orderNotes: "x".repeat(501),
      },
      fixedNow
    );
    expect(res.isValid).toBe(false);
    expect(res.errors.telegram).toBeTruthy();
    expect(res.errors.orderNotes).toBeTruthy();
  });
});

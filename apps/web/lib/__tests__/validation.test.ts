import { describe, expect, it } from "vitest";
import { validateCustomer } from "../validation";

describe("validateCustomer", () => {
  it("rejects empty street address and missing Phnom Penh khan", () => {
    const res = validateCustomer({
      name: "Sophea Chan",
      email: "sophea@example.com",
      phone: "012345678",
      address: "",
      cityProvince: "Phnom Penh",
      khanDistrict: "",
      streetAddress: "",
      paymentMethod: "khqr",
      shippingMethod: "phnom_penh_express",
    });
    expect(res.isValid).toBe(false);
    expect(res.errors.streetAddress).toBeTruthy();
    expect(res.errors.khanDistrict).toBeTruthy();
  });

  it("rejects invalid email and short phone number", () => {
    const res = validateCustomer({
      name: "Sophea Chan",
      email: "invalid-email",
      phone: "1234",
      address: "",
      cityProvince: "Phnom Penh",
      khanDistrict: "Daun Penh",
      streetAddress: "House #10, St 19",
      paymentMethod: "khqr",
      shippingMethod: "phnom_penh_express",
    });
    expect(res.isValid).toBe(false);
    expect(res.errors.email).toBeTruthy();
    expect(res.errors.phone).toBeTruthy();
  });

  it("accepts valid Phnom Penh KHQR and provincial COD checkouts", () => {
    const pp = validateCustomer({
      name: "Sophea Chan",
      email: "sophea@example.com",
      phone: "012 345 678",
      address: "",
      cityProvince: "Phnom Penh",
      khanDistrict: "Boeng Keng Kang (BKK)",
      streetAddress: "House #42, St 310",
      paymentMethod: "khqr",
      shippingMethod: "phnom_penh_express",
    });
    expect(pp.isValid).toBe(true);

    const provincial = validateCustomer({
      name: "Vireak Lim",
      email: "vireak@example.com",
      phone: "+85512345678",
      address: "",
      cityProvince: "Siem Reap",
      khanDistrict: "",
      streetAddress: "National Road 6",
      paymentMethod: "cod",
      shippingMethod: "provincial",
    });
    expect(provincial.isValid).toBe(true);
  });

  it("validates card fields when paymentMethod is card", () => {
    const res = validateCustomer({
      name: "Sophea Chan",
      email: "sophea@example.com",
      phone: "012345678",
      address: "",
      cityProvince: "Phnom Penh",
      khanDistrict: "Daun Penh",
      streetAddress: "House #10, St 19",
      paymentMethod: "card",
      shippingMethod: "phnom_penh_express",
      cardNumber: "1234",
      cardExpiry: "99",
      cardCvc: "1",
    });
    expect(res.isValid).toBe(false);
    expect(res.errors.cardNumber).toBeTruthy();
    expect(res.errors.cardExpiry).toBeTruthy();
    expect(res.errors.cardCvc).toBeTruthy();
  });
});

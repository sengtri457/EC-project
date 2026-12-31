import { describe, expect, it } from "vitest";
import { buildInvoiceHtml } from "../invoiceTemplate";
import type { Order } from "@/types";

const baseOrder: Order = {
  id: "ORD-20261228-AAA111",
  createdAt: "2026-12-28T10:00:00Z",
  status: "pending_payment",
  paymentStatus: "pending",
  subtotal: 40,
  shippingCost: 0,
  tax: 0,
  total: 40,
  customer: {
    name: "Sophea Chan",
    email: "sophea@example.com",
    phone: "012345678",
    address: "House #42, St 310, Phnom Penh",
    cityProvince: "Phnom Penh",
    streetAddress: "House #42, St 310",
    paymentMethod: "khqr",
    shippingMethod: "phnom_penh_express",
  },
  items: [
    {
      productId: 3,
      title: "Thermal Long Sleeve",
      price: 40,
      thumbnail: "",
      quantity: 1,
    },
  ],
};

describe("buildInvoiceHtml", () => {
  it("reflects pending payment instead of stamping Confirmed Order", () => {
    const html = buildInvoiceHtml(baseOrder);
    expect(html).toContain("Pending Payment");
    expect(html).toContain("Total Due");
    expect(html).not.toContain("Confirmed Order");
    expect(html).not.toContain("4242");
  });

  it("shows Paid and Amount Paid when order is paid", () => {
    const html = buildInvoiceHtml({
      ...baseOrder,
      status: "paid",
      paymentStatus: "paid",
    });
    expect(html).toContain("Paid");
    expect(html).toContain("Amount Paid");
  });

  it("shows Cancelled instead of Confirmed Order when cancelled", () => {
    const html = buildInvoiceHtml({
      ...baseOrder,
      status: "cancelled",
      paymentStatus: "expired",
    });
    expect(html).toContain("Cancelled");
    expect(html).not.toContain("Confirmed Order");
  });

  it("labels card payment without hardcoded 4242 fallback", () => {
    const html = buildInvoiceHtml({
      ...baseOrder,
      customer: {
        ...baseOrder.customer,
        paymentMethod: "card",
      },
    });
    expect(html).toContain("Card Payment");
    expect(html).not.toContain("4242");
  });

  it("renders Phnom Penh khanDistrict even when sangkatCommune is empty", () => {
    const html = buildInvoiceHtml({
      ...baseOrder,
      customer: {
        ...baseOrder.customer,
        cityProvince: "Phnom Penh",
        sangkatCommune: "",
        khanDistrict: "Daun Penh",
      },
    });
    expect(html).toContain("Khan Daun Penh");
  });

  it("does not prefix Khan or Sangkat onto provincial districts", () => {
    const withoutCommune = buildInvoiceHtml({
      ...baseOrder,
      customer: {
        ...baseOrder.customer,
        cityProvince: "Siem Reap",
        sangkatCommune: "",
        khanDistrict: "Krong Siem Reap",
      },
    });
    expect(withoutCommune).toContain("Krong Siem Reap");
    expect(withoutCommune).not.toContain("Khan Krong Siem Reap");

    const withCommune = buildInvoiceHtml({
      ...baseOrder,
      customer: {
        ...baseOrder.customer,
        cityProvince: "Siem Reap",
        sangkatCommune: "Sala Kamreuk",
        khanDistrict: "Krong Siem Reap",
      },
    });
    expect(withCommune).toContain("Sala Kamreuk, Krong Siem Reap");
    expect(withCommune).not.toContain("Khan ");
    expect(withCommune).not.toContain("Sangkat ");
  });
});

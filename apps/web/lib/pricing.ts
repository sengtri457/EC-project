import type { ShippingMethod } from "@/types";
import { isPhnomPenh } from "./cambodiaLocations";

export const KHR_RATE = 4100;
export const FREE_PP_SHIPPING_THRESHOLD = 30;

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateShipping(
  subtotal: number,
  shippingMethod: ShippingMethod = "phnom_penh_express",
  cityProvince: string = "Phnom Penh"
): number {
  const city = (cityProvince || "Phnom Penh").trim();
  if (!isPhnomPenh(city) || shippingMethod === "provincial") {
    return 2.5;
  }
  if (subtotal >= FREE_PP_SHIPPING_THRESHOLD) {
    return 0;
  }
  if (shippingMethod === "phnom_penh_standard") {
    return 1.0;
  }
  return 1.5;
}

export function calculateOrderTotals(
  subtotal: number,
  shippingMethod: ShippingMethod = "phnom_penh_express",
  cityProvince: string = "Phnom Penh"
) {
  const cleanSubtotal = roundMoney(subtotal);
  const shippingCost = calculateShipping(cleanSubtotal, shippingMethod, cityProvince);
  const tax = 0;
  const total = roundMoney(cleanSubtotal + shippingCost + tax);
  const totalKhr = Math.round(total * KHR_RATE);

  return {
    subtotal: cleanSubtotal,
    shippingCost,
    tax,
    total,
    totalKhr,
  };
}

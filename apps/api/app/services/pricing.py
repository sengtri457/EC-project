from decimal import Decimal, ROUND_HALF_UP

KHR_RATE = 4100
FREE_PP_SHIPPING_THRESHOLD = Decimal("30.00")
VALID_SHIPPING_METHODS = (
    "phnom_penh_express",
    "phnom_penh_standard",
    "provincial",
)


def is_phnom_penh(city_province: str | None) -> bool:
    return (city_province or "").strip().lower() == "phnom penh"


def calculate_shipping(
    subtotal: Decimal,
    shipping_method: str = "phnom_penh_express",
    city_province: str = "Phnom Penh",
) -> Decimal:
    city = (city_province or "Phnom Penh").strip()
    method = (shipping_method or "phnom_penh_express").strip().lower()

    if not is_phnom_penh(city) or method == "provincial":
        return Decimal("2.50")
    if subtotal >= FREE_PP_SHIPPING_THRESHOLD:
        return Decimal("0.00")
    if method == "phnom_penh_standard":
        return Decimal("1.00")
    return Decimal("1.50")


def calculate_totals(
    subtotal: Decimal,
    shipping_method: str = "phnom_penh_express",
    city_province: str = "Phnom Penh",
) -> dict:
    clean_subtotal = Decimal(str(subtotal)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    shipping_cost = calculate_shipping(clean_subtotal, shipping_method, city_province)
    tax = Decimal("0.00")
    total = (clean_subtotal + shipping_cost + tax).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    total_khr = int((total * KHR_RATE).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

    return {
        "subtotal": clean_subtotal,
        "shipping_cost": shipping_cost,
        "tax": tax,
        "total": total,
        "total_khr": total_khr,
    }

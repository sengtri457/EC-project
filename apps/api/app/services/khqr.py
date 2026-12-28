from decimal import Decimal, InvalidOperation
import requests
from bakong_khqr import KHQR

DEFAULT_BAKONG_API_BASE_URL = "https://api-bakong.nbc.gov.kh"


def tlv(tag: str, value: str) -> str:
    return f"{tag}{len(value):02d}{value}"


def crc16_ccitt_false(payload: str) -> str:
    crc = 0xFFFF
    for byte in payload.encode("utf-8"):
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = (crc << 1) ^ 0x1021
            else:
                crc <<= 1
            crc &= 0xFFFF
    return format(crc, "04X")


def verify_khqr_crc(qr_string: str) -> bool:
    if not isinstance(qr_string, str) or len(qr_string) < 8:
        return False
    if qr_string[-8:-4] != "6304":
        return False
    expected = crc16_ccitt_false(qr_string[:-4])
    return expected == qr_string[-4:].upper()


def generate_khqr(
    bakong_account_id: str,
    merchant_name: str,
    merchant_city: str,
    amount: Decimal | int | float | str,
    currency: str = "USD",
    bill_number: str = "",
    store_label: str | None = None,
    phone_number: str | None = None,
    terminal_label: str = "WEB",
) -> dict:
    clean_account = (bakong_account_id or "").strip()
    if not clean_account:
        raise ValueError("bakong_account_id is required.")

    clean_name = (merchant_name or "").strip()[:25]
    if not clean_name:
        raise ValueError("merchant_name is required.")

    clean_city = (merchant_city or "").strip()[:15]
    if not clean_city:
        raise ValueError("merchant_city is required.")

    clean_currency = (currency or "").strip().upper()
    if clean_currency not in ("USD", "KHR"):
        raise ValueError("currency must be 'USD' or 'KHR'.")

    try:
        amount_dec = Decimal(str(amount))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError("amount must be a valid positive number.") from exc

    if amount_dec <= 0:
        raise ValueError("amount must be greater than zero.")

    if clean_currency == "USD":
        sdk_amount: float | int = float(amount_dec.quantize(Decimal("0.01")))
        if sdk_amount <= 0:
            raise ValueError("USD amount must be at least 0.01.")
        out_amount: float | int = sdk_amount
    else:
        sdk_amount = int(round(amount_dec))
        if sdk_amount <= 0:
            raise ValueError("KHR amount must be a positive integer.")
        out_amount = sdk_amount

    clean_bill = (bill_number or "").strip()[:25] or None
    clean_store = (store_label or "").strip()[:25] or None
    clean_phone = (phone_number or "").strip()[:25] or None
    clean_terminal = (terminal_label or "").strip()[:25] or None

    khqr = KHQR()
    response = khqr.create_qr(
        account_id=clean_account,
        merchant_name=clean_name,
        merchant_city=clean_city,
        amount=sdk_amount,
        currency=clean_currency,
        bill_number=clean_bill,
        store_label=clean_store,
        phone_number=clean_phone,
        terminal_label=clean_terminal,
        static=False,
    )
    qr_string = str(response)
    md5_hash = getattr(response, "md5", None) or khqr.generate_md5(qr_string)

    return {
        "qr_string": qr_string,
        "md5": md5_hash,
        "amount": out_amount,
        "currency": clean_currency,
        "merchant_name": clean_name,
        "merchant_city": clean_city,
        "bakong_account_id": clean_account,
        "bill_number": clean_bill or "",
    }


def check_bakong_payment(
    md5_hash: str,
    api_base_url: str = DEFAULT_BAKONG_API_BASE_URL,
    api_token: str = "",
) -> dict:
    clean_token = (api_token or "").strip()
    if not clean_token:
        return {
            "configured": False,
            "paid": False,
            "status": "UNPAID",
            "message": "Bakong API token not configured; demo confirmation available.",
        }

    clean_base = (api_base_url or DEFAULT_BAKONG_API_BASE_URL).strip().rstrip("/")
    if clean_base in (DEFAULT_BAKONG_API_BASE_URL, f"{DEFAULT_BAKONG_API_BASE_URL}/v1"):
        client = KHQR(bakong_token=clean_token)
    else:
        relay_url = clean_base if clean_base.endswith("/v1") else f"{clean_base}/v1"
        client = KHQR(token=clean_token, base_url=relay_url)

    try:
        result = client.check_payment(md5_hash)
    except (ValueError, requests.RequestException, RuntimeError) as exc:
        return {
            "configured": True,
            "paid": False,
            "status": "ERROR",
            "error": str(exc),
        }

    status_str = result[0] if isinstance(result, tuple) else str(result)
    return {
        "configured": True,
        "paid": status_str == "PAID",
        "status": status_str,
    }

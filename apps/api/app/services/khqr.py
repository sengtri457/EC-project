from decimal import Decimal, InvalidOperation
import requests
from bakong_khqr import KHQR

DEFAULT_BAKONG_API_BASE_URL = "https://api-bakong.nbc.gov.kh"
NBC_BAKONG_API_BASE_URLS = {
    "https://api-bakong.nbc.gov.kh",
    "https://api-bakong.nbc.gov.kh/v1",
    "https://sit-api-bakong.nbc.gov.kh",
    "https://sit-api-bakong.nbc.gov.kh/v1",
}
BAKONG_REQUEST_TIMEOUT_SECONDS = 12
BAKONG_UNPAID_ERROR_CODES = {1, 3}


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


def _parse_json_dict(response: requests.Response) -> dict | None:
    try:
        data = response.json()
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _normalize_error_code(raw_code) -> int | None:
    if isinstance(raw_code, int) and not isinstance(raw_code, bool):
        return raw_code
    if isinstance(raw_code, str) and raw_code.strip().isdigit():
        return int(raw_code.strip())
    return None


def _format_nbc_http_error(status_code: int, response_message: str) -> str:
    if status_code == 400:
        return (
            response_message
            or "Bad request to Bakong API. Please check your input parameters and try again."
        )
    if status_code == 401:
        return "Your Bakong Developer Token is incorrect or expired (HTTP 401). Please renew it through Bakong Developer."
    if status_code == 403:
        return "Bakong API only accepts requests from Cambodia IP addresses (HTTP 403). Your IP may be blocked or restricted."
    if status_code == 404:
        return "The requested Bakong API endpoint does not exist (HTTP 404). Please check the endpoint URL."
    if status_code == 429:
        return "Too many requests to Bakong API (HTTP 429). Please wait before trying again."
    if status_code == 500:
        return "Bakong server encountered an internal error (HTTP 500). Please try again later."
    if status_code == 503:
        if response_message:
            return f"Bakong service unavailable (HTTP 503): {response_message}"
        return "Bakong service is currently unavailable (HTTP 503). Please try again later."
    if status_code in (502, 504):
        if response_message:
            return f"Bakong gateway unavailable (HTTP {status_code}): {response_message}"
        return f"Bakong server is temporarily busy (HTTP {status_code}). Please try again later."
    if response_message:
        return f"Bakong API error (HTTP {status_code}): {response_message}"
    return f"Bakong API returned HTTP {status_code}."


def _check_nbc_bakong_payment(
    md5_hash: str,
    api_v1_url: str,
    api_token: str,
) -> dict:
    try:
        response = requests.post(
            f"{api_v1_url}/check_transaction_by_md5",
            json={"md5": md5_hash},
            headers={
                "Authorization": f"Bearer {api_token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            timeout=BAKONG_REQUEST_TIMEOUT_SECONDS,
        )
    except requests.Timeout:
        return {
            "configured": True,
            "paid": False,
            "status": "ERROR",
            "error": "Bakong API timed out. Please try again later.",
        }
    except requests.RequestException as exc:
        return {
            "configured": True,
            "paid": False,
            "status": "ERROR",
            "error": f"Failed to reach Bakong API: {exc}",
        }

    body = _parse_json_dict(response)
    error_code = (
        _normalize_error_code(body.get("errorCode")) if body is not None else None
    )
    response_message = (
        str(body.get("responseMessage") or "").strip() if body is not None else ""
    )

    if response.status_code not in (200, 201):
        result: dict = {
            "configured": True,
            "paid": False,
            "status": "ERROR",
            "error": _format_nbc_http_error(response.status_code, response_message),
            "httpStatus": response.status_code,
        }
        if error_code is not None:
            result["errorCode"] = error_code
        return result

    if body is None:
        return {
            "configured": True,
            "paid": False,
            "status": "ERROR",
            "error": "Bakong API returned an invalid JSON response.",
            "httpStatus": response.status_code,
        }

    if body.get("responseCode") == 0:
        return {
            "configured": True,
            "paid": True,
            "status": "PAID",
        }

    if error_code in BAKONG_UNPAID_ERROR_CODES or (
        error_code is None
        and (not response_message or "not found" in response_message.lower())
    ):
        return {
            "configured": True,
            "paid": False,
            "status": "UNPAID",
        }

    lower_message = response_message.lower()
    if error_code == 6 or "unauthorized" in lower_message:
        error_msg = "Your Bakong Developer Token is incorrect or expired. Please renew it through Bakong Developer."
    elif (
        error_code == 20
        or "unavailable" in lower_message
        or "maintenance" in lower_message
    ):
        error_msg = f"Bakong service unavailable: {response_message or 'Service is currently unavailable. Please try again later.'}"
    else:
        error_msg = response_message or f"Bakong API returned error code {error_code}."

    result = {
        "configured": True,
        "paid": False,
        "status": "ERROR",
        "error": error_msg,
        "httpStatus": response.status_code,
    }
    if error_code is not None:
        result["errorCode"] = error_code
    return result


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
    normalized_base = clean_base.lower()
    if normalized_base in NBC_BAKONG_API_BASE_URLS:
        nbc_v1_url = (
            clean_base if normalized_base.endswith("/v1") else f"{clean_base}/v1"
        )
        return _check_nbc_bakong_payment(
            md5_hash,
            api_v1_url=nbc_v1_url,
            api_token=clean_token,
        )

    relay_url = clean_base if normalized_base.endswith("/v1") else f"{clean_base}/v1"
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

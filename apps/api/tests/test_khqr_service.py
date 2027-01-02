import hashlib
from decimal import Decimal
import pytest
import requests
from app.config import build_config
from app.services import khqr as khqr_service
from app.services.khqr import (
    check_bakong_payment,
    crc16_ccitt_false,
    generate_khqr,
    tlv,
    verify_khqr_crc,
)


def test_tlv_and_crc16_ccitt_false_standard_vector():
    assert tlv("58", "KH") == "5802KH"
    assert crc16_ccitt_false("123456789") == "29B1"
    assert verify_khqr_crc("") is False
    assert verify_khqr_crc("1234567") is False
    assert verify_khqr_crc("0002010102129999ABCD") is False


def test_generate_khqr_usd_produces_valid_emvco_payload():
    result = generate_khqr(
        bakong_account_id="clothes_shop@aclb",
        merchant_name="Clothes Shop",
        merchant_city="Phnom Penh",
        amount=Decimal("42.50"),
        currency="USD",
        bill_number="ORD-2026-001",
    )
    qr = result["qr_string"]
    assert qr.startswith("000201010212")
    assert "clothes_shop@aclb" in qr
    assert "5303840" in qr
    assert "540442.5" in qr
    assert "5802KH" in qr
    assert "ORD-2026-001" in qr
    assert len(result["md5"]) == 32
    assert result["md5"] == hashlib.md5(qr.encode("utf-8")).hexdigest()
    assert result["amount"] == 42.5
    assert result["currency"] == "USD"
    assert result["merchant_name"] == "Clothes Shop"
    assert result["merchant_city"] == "Phnom Penh"
    assert result["bakong_account_id"] == "clothes_shop@aclb"
    assert result["bill_number"] == "ORD-2026-001"
    assert verify_khqr_crc(qr) is True

    tampered = qr[:-1] + ("0" if qr[-1] != "0" else "1")
    assert verify_khqr_crc(tampered) is False


def test_generate_khqr_khr_produces_valid_emvco_payload():
    result = generate_khqr(
        bakong_account_id="clothes_shop@aclb",
        merchant_name="Clothes Shop",
        merchant_city="Phnom Penh",
        amount=184500,
        currency="KHR",
        bill_number="ORD-2026-002",
    )
    qr = result["qr_string"]
    assert qr.startswith("000201010212")
    assert "5303116" in qr
    assert "5406184500" in qr
    assert "5802KH" in qr
    assert len(result["md5"]) == 32
    assert result["md5"] == hashlib.md5(qr.encode("utf-8")).hexdigest()
    assert result["amount"] == 184500
    assert result["currency"] == "KHR"
    assert verify_khqr_crc(qr) is True


@pytest.mark.parametrize(
    "kwargs",
    [
        {"bakong_account_id": "", "amount": Decimal("10.00"), "currency": "USD"},
        {"bakong_account_id": "shop@aclb", "amount": Decimal("0"), "currency": "USD"},
        {"bakong_account_id": "shop@aclb", "amount": Decimal("-5.00"), "currency": "USD"},
        {"bakong_account_id": "shop@aclb", "amount": Decimal("10.00"), "currency": "EUR"},
        {"bakong_account_id": "shop@aclb", "amount": "not-a-number", "currency": "USD"},
    ],
)
def test_generate_khqr_rejects_invalid_inputs(kwargs):
    with pytest.raises(ValueError):
        generate_khqr(
            merchant_name="Clothes Shop",
            merchant_city="Phnom Penh",
            **kwargs,
        )


def test_check_bakong_payment_returns_unconfigured_when_token_empty():
    result = check_bakong_payment(
        "a" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="",
    )
    assert result["configured"] is False
    assert result["paid"] is False
    assert result["status"] == "UNPAID"
    assert "not configured" in result["message"].lower()


class FakeResponse:
    def __init__(self, status_code: int, payload=None, json_error: bool = False):
        self.status_code = status_code
        self._payload = payload
        self._json_error = json_error

    def json(self):
        if self._json_error:
            raise ValueError("Invalid JSON")
        return self._payload


def test_check_bakong_payment_uses_nbc_mode_and_handles_statuses(monkeypatch):
    calls = []
    state: dict = {"response": FakeResponse(200, {"responseCode": 0, "data": {"hash": "abc"}})}

    def fake_post(url, json=None, headers=None, timeout=None):
        calls.append((url, json, headers, timeout))
        return state["response"]

    monkeypatch.setattr(khqr_service.requests, "post", fake_post)

    paid = check_bakong_payment(
        "b" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert paid == {"configured": True, "paid": True, "status": "PAID"}
    assert calls[-1][0] == "https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5"
    assert calls[-1][1] == {"md5": "b" * 32}
    assert calls[-1][2]["Authorization"] == "Bearer test-token"

    state["response"] = FakeResponse(
        200,
        {
            "responseCode": 1,
            "errorCode": 1,
            "responseMessage": "Transaction could not be found.",
        },
    )
    unpaid = check_bakong_payment(
        "b" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh/v1",
        api_token="test-token",
    )
    assert unpaid == {"configured": True, "paid": False, "status": "UNPAID"}
    assert calls[-1][0] == "https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5"

    state["response"] = FakeResponse(
        200,
        {
            "responseCode": 1,
            "errorCode": 3,
            "responseMessage": "Transaction failed.",
        },
    )
    failed = check_bakong_payment(
        "b" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert failed == {"configured": True, "paid": False, "status": "UNPAID"}


def test_check_bakong_payment_surfaces_nbc_503_and_error_codes(monkeypatch):
    state: dict = {}

    def fake_post(url, json=None, headers=None, timeout=None):
        return state["response"]

    monkeypatch.setattr(khqr_service.requests, "post", fake_post)

    # HTTP 503 with valid Bakong JSON body (errorCode 20)
    state["response"] = FakeResponse(
        503,
        {
            "responseCode": 1,
            "responseMessage": "Service is currently unavailable. Please try again later.",
            "errorCode": 20,
            "data": None,
        },
    )
    unavailable = check_bakong_payment(
        "e" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert unavailable["configured"] is True
    assert unavailable["paid"] is False
    assert unavailable["status"] == "ERROR"
    assert unavailable["httpStatus"] == 503
    assert unavailable["errorCode"] == 20
    assert "503" in unavailable["error"].lower()
    assert "unavailable" in unavailable["error"].lower()

    # HTTP 503 with non-JSON body
    state["response"] = FakeResponse(503, json_error=True)
    unavailable_html = check_bakong_payment(
        "e" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert unavailable_html["status"] == "ERROR"
    assert unavailable_html["httpStatus"] == 503
    assert "503" in unavailable_html["error"]

    # HTTP 401 with Bakong errorCode 6
    state["response"] = FakeResponse(
        401,
        {
            "responseCode": 1,
            "responseMessage": "Unauthorized",
            "errorCode": 6,
            "data": None,
        },
    )
    unauthorized = check_bakong_payment(
        "e" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert unauthorized["status"] == "ERROR"
    assert unauthorized["httpStatus"] == 401
    assert unauthorized["errorCode"] == 6
    assert "expired" in unauthorized["error"].lower()

    # HTTP 403 with HTML body (geo-block)
    state["response"] = FakeResponse(403, json_error=True)
    forbidden = check_bakong_payment(
        "e" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert forbidden["status"] == "ERROR"
    assert forbidden["httpStatus"] == 403
    assert "cambodia ip" in forbidden["error"].lower()

    # HTTP 200 with Bakong errorCode 6 (Unauthorized)
    state["response"] = FakeResponse(
        200,
        {
            "responseCode": 1,
            "responseMessage": "Unauthorized",
            "errorCode": 6,
            "data": None,
        },
    )
    unauth_200 = check_bakong_payment(
        "e" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert unauth_200["status"] == "ERROR"
    assert unauth_200["errorCode"] == 6
    assert "expired" in unauth_200["error"].lower()

    # HTTP 200 with Bakong errorCode 20 (Service unavailable)
    state["response"] = FakeResponse(
        200,
        {
            "responseCode": 1,
            "responseMessage": "Service is currently unavailable. Please try again later.",
            "errorCode": 20,
            "data": None,
        },
    )
    unavail_200 = check_bakong_payment(
        "e" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert unavail_200["status"] == "ERROR"
    assert unavail_200["errorCode"] == 20
    assert "unavailable" in unavail_200["error"].lower()


def test_check_bakong_payment_supports_custom_base_url(monkeypatch):
    seen_urls = []

    class FakeKHQR:
        def __init__(self, bakong_token=None, base_url=None, token=None):
            seen_urls.append(base_url)

        def check_payment(self, md5_hash):
            return "UNPAID"

    monkeypatch.setattr(khqr_service, "KHQR", FakeKHQR)

    check_bakong_payment(
        "c" * 32,
        api_base_url="https://relay.example.com",
        api_token="relay-token",
    )
    check_bakong_payment(
        "c" * 32,
        api_base_url="https://relay.example.com/v1",
        api_token="relay-token",
    )
    assert seen_urls == [
        "https://relay.example.com/v1",
        "https://relay.example.com/v1",
    ]


def test_check_bakong_payment_catches_network_errors(monkeypatch):
    def timeout_post(url, json=None, headers=None, timeout=None):
        raise requests.Timeout("Bakong API timed out")

    monkeypatch.setattr(khqr_service.requests, "post", timeout_post)
    nbc_result = check_bakong_payment(
        "d" * 32,
        api_base_url="https://api-bakong.nbc.gov.kh",
        api_token="test-token",
    )
    assert nbc_result["configured"] is True
    assert nbc_result["paid"] is False
    assert nbc_result["status"] == "ERROR"
    assert "timed out" in nbc_result["error"].lower()

    class FailingKHQR:
        def __init__(self, bakong_token=None, base_url=None, token=None):
            pass

        def check_payment(self, md5_hash):
            raise requests.Timeout("Bakong API timed out")

    monkeypatch.setattr(khqr_service, "KHQR", FailingKHQR)
    relay_result = check_bakong_payment(
        "d" * 32,
        api_base_url="https://relay.example.com",
        api_token="test-token",
    )
    assert relay_result["configured"] is True
    assert relay_result["paid"] is False
    assert relay_result["status"] == "ERROR"
    assert "timed out" in relay_result["error"].lower()


def test_build_config_supports_bakong_env_aliases_and_precedence(monkeypatch):
    for name in (
        "BAKONG_API_TOKEN",
        "BAKONG_ACCESS_TOKEN",
        "BAKONG_API_BASE_URL",
        "BAKONG_API_URL",
    ):
        monkeypatch.delenv(name, raising=False)

    default_cfg = build_config()
    assert default_cfg["BAKONG_API_TOKEN"] == ""
    assert default_cfg["BAKONG_API_BASE_URL"] == "https://api-bakong.nbc.gov.kh"

    monkeypatch.setenv("BAKONG_API_TOKEN", "   ")
    monkeypatch.setenv("BAKONG_ACCESS_TOKEN", " alias-token ")
    monkeypatch.setenv("BAKONG_API_BASE_URL", "")
    monkeypatch.setenv("BAKONG_API_URL", " https://relay.example.com ")

    alias_cfg = build_config()
    assert alias_cfg["BAKONG_API_TOKEN"] == "alias-token"
    assert alias_cfg["BAKONG_API_BASE_URL"] == "https://relay.example.com"

    monkeypatch.setenv("BAKONG_API_TOKEN", "canonical-token")
    monkeypatch.setenv("BAKONG_API_BASE_URL", "https://canonical.example.com")

    canonical_cfg = build_config()
    assert canonical_cfg["BAKONG_API_TOKEN"] == "canonical-token"
    assert canonical_cfg["BAKONG_API_BASE_URL"] == "https://canonical.example.com"

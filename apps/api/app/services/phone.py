import re
import secrets

PHONE_ALLOWED_CHARS_PATTERN = re.compile(r"^\+?[\d\s\-().]+$")
SUBSCRIBER_PATTERN = re.compile(r"^[1-9]\d{7,8}$")
CAMBODIA_PHONE_ERROR = (
    "Enter a valid Cambodia phone number (e.g. 012 345 678 or +855 12 345 678)."
)


def normalize_cambodia_phone(value: str | None) -> str | None:
    raw = (value or "").strip()
    if not raw or not PHONE_ALLOWED_CHARS_PATTERN.match(raw):
        return None

    digits = re.sub(r"\D", "", raw)
    if digits.startswith("00855"):
        subscriber = digits[5:]
        if subscriber.startswith("0"):
            subscriber = subscriber[1:]
    elif digits.startswith("855"):
        subscriber = digits[3:]
        if subscriber.startswith("0"):
            subscriber = subscriber[1:]
    elif digits.startswith("0"):
        subscriber = digits[1:]
    elif len(digits) in (8, 9):
        subscriber = digits
    else:
        return None

    if not SUBSCRIBER_PATTERN.match(subscriber):
        return None
    return f"0{subscriber}"


def is_valid_cambodia_phone(value: str | None) -> bool:
    return normalize_cambodia_phone(value) is not None


def phones_match(first: str | None, second: str | None) -> bool:
    norm_a = normalize_cambodia_phone(first)
    norm_b = normalize_cambodia_phone(second)
    if norm_a and norm_b:
        return secrets.compare_digest(norm_a, norm_b)

    digits_a = re.sub(r"\D", "", first or "")
    digits_b = re.sub(r"\D", "", second or "")
    if len(digits_a) >= 7 and len(digits_b) >= 7:
        return secrets.compare_digest(digits_a, digits_b)
    return False

"""HMAC-SHA256 request authentication and payload-size defenses for the Engine Service."""

from __future__ import annotations

import hashlib
import hmac
import os
import time

MAX_BODY_BYTES = 16_384
MAX_CLOCK_SKEW_SECONDS = 60
MIN_HMAC_SECRET_LEN = 32


class HmacVerificationError(Exception):
    """Raised when an incoming server-to-server request fails HMAC verification."""


def compute_hmac_signature(secret: str, timestamp: str, raw_body: bytes) -> str:
    mac = hmac.new(secret.encode("utf-8"), digestmod=hashlib.sha256)
    mac.update(timestamp.encode("utf-8"))
    mac.update(b".")
    mac.update(raw_body)
    return mac.hexdigest()


def verify_hmac_request(
    *,
    secret: str,
    timestamp_header: str | None,
    signature_header: str | None,
    raw_body: bytes,
    now: int | None = None,
) -> None:
    if len(secret) < MIN_HMAC_SECRET_LEN:
        raise HmacVerificationError("Server HMAC secret is not configured securely")

    if not timestamp_header or not signature_header:
        raise HmacVerificationError("Missing HMAC authentication headers")

    if not timestamp_header.isdigit():
        raise HmacVerificationError("Invalid timestamp header format")

    timestamp = int(timestamp_header)
    current_time = int(time.time()) if now is None else now
    if abs(current_time - timestamp) > MAX_CLOCK_SKEW_SECONDS:
        raise HmacVerificationError("Request timestamp outside allowed clock-skew window")

    expected = compute_hmac_signature(secret, timestamp_header, raw_body)
    if not hmac.compare_digest(expected, signature_header.strip().lower()):
        raise HmacVerificationError("Invalid request signature")


def load_hmac_secret(explicit_secret: str | None = None) -> str:
    if explicit_secret is not None:
        return explicit_secret
    return os.environ.get("ENGINE_HMAC_SECRET", "")

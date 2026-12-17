"""Sign-in for the RushDesk interface and API: passwords, signed tokens, roles and a lockout.

The application is stateless on purpose (a web session would hold a Community Edition licence unit), so a sign-in
returns a signed token that the browser sends on every call. Nothing here needs IRIS: the ``store`` is any mapping,
and the application passes one that keeps its keys in a global.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
from typing import MutableMapping

ITERATIONS = 120_000
TOKEN_SECONDS = 12 * 3600
MAX_FAILS = 5
LOCK_SECONDS = 300
ROLES = ("manager", "viewer")
PUBLIC = {("GET", "/v1/health"), ("GET", "/v1/openapi"), ("GET", "/v1/auth/config"), ("POST", "/v1/auth/login")}

# Accounts created on the first install. Change them with RushDesk.Install.Users.Set, or turn the check off with
# ``set ^RushDesk.Config("auth")="off"``.
DEMO_USERS = (("demo", "demo", "manager"), ("guest", "guest", "viewer"))


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_password(password: str, salt: bytes | None = None, iterations: int = ITERATIONS) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    return f"pbkdf2${iterations}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iterations, salt, digest = stored.split("$")
        again = hashlib.pbkdf2_hmac("sha256", password.encode(), _unb64(salt), int(iterations))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(again, _unb64(digest))


def _name(username) -> str:
    return str(username or "").strip().lower()


def set_user(store: MutableMapping, username: str, password: str, role: str) -> dict:
    name = _name(username)
    if not name or any(c in name for c in "|: \t\n"):
        raise ValueError("The user name must be a single word")
    if role not in ROLES:
        raise ValueError(f"The role must be one of {', '.join(ROLES)}")
    if len(password) < 4:
        raise ValueError("The password needs at least 4 characters")
    store[f"user|{name}"] = json.dumps({"name": name, "role": role, "hash": hash_password(password)})
    store.pop(f"fail|{name}", None)
    return {"name": name, "role": role}


def seed(store: MutableMapping) -> list[str]:
    """Creates the demo accounts when there is no account yet. Existing accounts are never touched."""
    if any(str(k).startswith("user|") for k in store):
        return []
    for name, password, role in DEMO_USERS:
        set_user(store, name, password, role)
    return [u[0] for u in DEMO_USERS]


def _secret(store: MutableMapping) -> bytes:
    if "secret" not in store:
        store["secret"] = _b64(secrets.token_bytes(32))
    return _unb64(store["secret"])


def issue_token(store: MutableMapping, name: str, role: str, now: float) -> tuple[str, float]:
    expires = now + TOKEN_SECONDS
    body = _b64(json.dumps({"u": name, "r": role, "exp": int(expires)}, separators=(",", ":")).encode())
    sig = _b64(hmac.new(_secret(store), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}", expires


def verify_token(store: MutableMapping, token: str, now: float) -> dict | None:
    """The user a token belongs to, or None when it is forged, expired or its account is gone or changed role."""
    try:
        body, sig = token.split(".")
        good = hmac.new(_secret(store), body.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(good, _unb64(sig)):
            return None
        claim = json.loads(_unb64(body))
        if claim["exp"] < now:
            return None
        account = json.loads(store[f"user|{claim['u']}"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None
    if account["role"] != claim["r"]:
        return None
    return {"name": account["name"], "role": account["role"], "expiresAt": claim["exp"]}


def login(store: MutableMapping, username, password, now: float) -> tuple[int, dict]:
    name = _name(username)
    if not name or not isinstance(password, str) or not password:
        return 400, {"error": "bad_request", "message": "Enter a user name and a password."}
    fails = json.loads(store.get(f"fail|{name}", '{"count": 0, "since": 0}'))
    if fails["count"] >= MAX_FAILS and now - fails["since"] < LOCK_SECONDS:
        wait = int(LOCK_SECONDS - (now - fails["since"])) + 1
        return 429, {"error": "too_many_attempts", "message": f"Too many wrong passwords. Try again in {wait} seconds.", "retryAfter": wait}
    raw = store.get(f"user|{name}")
    account = json.loads(raw) if raw else None
    # An unknown user costs the same time as a known one, so the answer time does not reveal which names exist.
    ok = verify_password(password, account["hash"] if account else hash_password("x"))
    if not account or not ok:
        if fails["count"] >= MAX_FAILS or now - fails["since"] >= LOCK_SECONDS:
            fails = {"count": 0, "since": now}
        fails["count"] += 1
        if fails["count"] == 1:
            fails["since"] = now
        store[f"fail|{name}"] = json.dumps(fails)
        return 401, {"error": "invalid_credentials", "message": "That user name and password do not match."}
    store.pop(f"fail|{name}", None)
    token, expires = issue_token(store, account["name"], account["role"], now)
    return 200, {"token": token, "expiresAt": int(expires), "user": {"name": account["name"], "role": account["role"]}}


def _bearer(header: str | None) -> str:
    parts = (header or "").split(None, 1)
    return parts[1].strip() if len(parts) == 2 and parts[0].lower() == "bearer" else ""


def check(store: MutableMapping, header: str | None, method: str, path: str, now: float) -> tuple[int, dict | None, dict | None]:
    """Whether a request may go on. Returns (status, error body or None, user or None)."""
    method, path = method.upper(), "/" + path.strip("/").split("?")[0]
    if method == "OPTIONS" or (method, path) in PUBLIC:
        return 200, None, None
    user = verify_token(store, _bearer(header), now)
    if user is None:
        return 401, {"error": "unauthorized", "message": "Sign in to use RushDesk."}, None
    if method not in ("GET", "HEAD") and user["role"] != "manager":
        return 403, {"error": "forbidden", "message": "Your account can look but not change anything."}, user
    return 200, None, user

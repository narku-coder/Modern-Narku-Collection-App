from datetime import datetime, timedelta, timezone
from functools import wraps
from typing import Any

from flask import current_app, g, jsonify, request
import jwt


def create_access_token(
    subject: str,
    role: str = "reader",
    expires_in_minutes: int = 60,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    """Mint a short-lived HS256 JWT (useful for local/dev testing or CLI scripts)."""
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iss": current_app.config["JWT_ISSUER"],
        "iat": now,
        "exp": now + timedelta(minutes=expires_in_minutes),
    }
    if extra_claims:
        payload.update(extra_claims)

    return jwt.encode(
        payload,
        current_app.config["JWT_SECRET"],
        algorithm=current_app.config["JWT_ALGORITHM"],
    )


def decode_bearer_token(token: str) -> dict[str, Any]:
    """Decode and validate a Bearer JWT using app config."""
    secret = current_app.config["JWT_SECRET"]
    algorithm = current_app.config["JWT_ALGORITHM"]
    issuer = current_app.config["JWT_ISSUER"]

    return jwt.decode(
        token,
        secret,
        algorithms=[algorithm],
        issuer=issuer,
        options={"require": ["exp", "iat", "sub"]},
    )


def require_role(*allowed_roles: str):
    """Enforce a valid Bearer JWT and optional role allowlist on API routes."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth_header = request.headers.get("Authorization", "")
            if not auth_header.startswith("Bearer "):
                return (
                    jsonify(
                        {
                            "error": "unauthorized",
                            "message": "Missing Bearer token",
                        }
                    ),
                    401,
                )

            token = auth_header.removeprefix("Bearer ").strip()
            if not token:
                return (
                    jsonify(
                        {
                            "error": "unauthorized",
                            "message": "Empty Bearer token",
                        }
                    ),
                    401,
                )

            try:
                payload = decode_bearer_token(token)
            except jwt.ExpiredSignatureError:
                return (
                    jsonify(
                        {
                            "error": "unauthorized",
                            "message": "Token has expired",
                        }
                    ),
                    401,
                )
            except jwt.PyJWTError:
                return (
                    jsonify(
                        {
                            "error": "unauthorized",
                            "message": "Invalid token",
                        }
                    ),
                    401,
                )

            role = payload.get("role", "reader")
            if allowed_roles and role not in allowed_roles:
                return (
                    jsonify(
                        {
                            "error": "forbidden",
                            "message": "Insufficient permissions",
                        }
                    ),
                    403,
                )

            g.current_user = payload
            return fn(*args, **kwargs)

        return wrapper

    return decorator

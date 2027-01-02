from datetime import datetime, timedelta, timezone

import jwt
from flask import Blueprint, current_app, jsonify, request
from psycopg import sql
from psycopg.rows import dict_row
from werkzeug.security import check_password_hash

from app.db import get_connection

auth_bp = Blueprint("auth", __name__)


def _users_table() -> sql.Composed:
    schema = str(current_app.config.get("DB_SCHEMA") or "sql3813577").strip()
    return sql.SQL("{}.{}").format(sql.Identifier(schema), sql.Identifier("users"))


@auth_bp.route("/auth/login", methods=["POST", "OPTIONS"])
def login():
    if request.method == "OPTIONS":
        return ("", 204)

    data = request.get_json(silent=True) or {}
    username = str(data.get("username") or "").strip()
    password = str(data.get("password") or "")

    if not username or not password:
        return jsonify({"error": "validation_error", "message": "Username and password are required."}), 400

    conn = None
    try:
        conn = get_connection()
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                sql.SQL("SELECT user_id, username, password_hash, role FROM {} WHERE username = %s").format(
                    _users_table()
                ),
                (username,),
            )
            user = cur.fetchone()
    finally:
        if conn is not None:
            conn.close()

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "unauthorized", "message": "Invalid username or password."}), 401

    secret = current_app.config["JWT_SECRET"]
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["user_id"]),
        "username": user["username"],
        "role": user["role"],
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=24)).timestamp()),
    }
    token = jwt.encode(payload, secret, algorithm="HS256")
    return jsonify({"token": token, "user": {"username": user["username"], "role": user["role"]}}), 200

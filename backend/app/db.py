from typing import Any

from flask import current_app
import mysql.connector
from mysql.connector import Error


def get_connection():
    """Create a MySQL connection using Flask config (with safe env/default fallbacks)."""
    cfg = current_app.config if current_app else {}
    host = cfg.get("DB_HOST", "localhost")
    port = int(cfg.get("DB_PORT", 3306))
    user = cfg.get("DB_USER", "NarkuUser")
    password = cfg.get("DB_PASSWORD", "")
    database = cfg.get("DB_NAME", "Collection")

    try:
        return mysql.connector.connect(
            host=host,
            port=port,
            user=user,
            password=password,
            database=database,
            autocommit=False,
        )
    except Error as exc:
        raise RuntimeError(f"Database connection failed for '{database}'@{host}:{port}") from exc


def ping_db() -> bool:
    """Verify database connectivity for /readyz checks."""
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("SELECT 1")
        cur.fetchone()
        return True
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()


def fetch_paginated(
    table: str,
    id_col: str,
    search_cols: tuple[str, ...],
    q: str,
    page: int,
    per_page: int,
    field: str | None = None,
    allowed_fields: set[str] | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Run parameterized paginated queries with safe column whitelisting."""
    offset = (page - 1) * per_page
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True, buffered=True)

        if q:
            like = f"%{q}%"
            if field and allowed_fields and field in allowed_fields:
                where_sql = f"{field} LIKE %s"
                params: tuple[Any, ...] = (like,)
            else:
                where_sql = " OR ".join(f"{col} LIKE %s" for col in search_cols)
                params = tuple(like for _ in search_cols)

            cur.execute(f"SELECT COUNT(*) AS total FROM {table} WHERE {where_sql}", params)
            total = cur.fetchone()["total"]

            cur.execute(
                f"""
                SELECT * FROM {table}
                WHERE {where_sql}
                ORDER BY {id_col} ASC
                LIMIT %s OFFSET %s
                """,
                params + (per_page, offset),
            )
        else:
            cur.execute(f"SELECT COUNT(*) AS total FROM {table}")
            total = cur.fetchone()["total"]

            cur.execute(
                f"""
                SELECT * FROM {table}
                ORDER BY {id_col} ASC
                LIMIT %s OFFSET %s
                """,
                (per_page, offset),
            )

        rows = cur.fetchall()
        return rows, total
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()


def insert_row(
    table: str,
    columns: tuple[str, ...],
    values: tuple[Any, ...],
) -> int | None:
    """Insert a row with explicit commit/rollback and guaranteed cleanup."""
    placeholders = ", ".join(["%s"] * len(columns))
    col_sql = ", ".join(columns)
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(f"INSERT INTO {table} ({col_sql}) VALUES ({placeholders})", values)
        conn.commit()
        return getattr(cur, "lastrowid", None)
    except Exception:
        if conn is not None:
            conn.rollback()
        raise
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

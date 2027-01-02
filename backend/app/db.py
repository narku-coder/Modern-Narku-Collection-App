import re
from typing import Any

from flask import current_app
import psycopg
from psycopg import sql
from psycopg.rows import dict_row

_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _validate_ident(name: str, label: str = "identifier") -> str:
    if not _IDENT_RE.match(name):
        raise ValueError(f"Invalid SQL {label}: {name!r}")
    return name


def _get_schema(cfg: dict[str, Any]) -> str:
    schema = str(cfg.get("DB_SCHEMA") or "sql3813577").strip()
    return _validate_ident(schema, "schema")


def _qualified_table(table: str, schema: str) -> sql.Composed:
    _validate_ident(table, "table")
    return sql.SQL("{}.{}").format(sql.Identifier(schema), sql.Identifier(table))


def get_connection():
    """Create a PostgreSQL connection using DATABASE_URL or discrete DB_* config values."""
    cfg = current_app.config if current_app else {}
    database_url = (cfg.get("DATABASE_URL") or "").strip()
    schema = _get_schema(cfg)

    host = cfg.get("DB_HOST", "localhost")
    port = int(cfg.get("DB_PORT", 5432))
    database = cfg.get("DB_NAME", "postgres")
    user = cfg.get("DB_USER", "postgres")
    password = cfg.get("DB_PASSWORD", "")
    sslmode = cfg.get("DB_SSLMODE")

    try:
        if database_url:
            conn = psycopg.connect(database_url, autocommit=False)
        else:
            connect_kwargs: dict[str, Any] = {
                "host": host,
                "port": port,
                "dbname": database,
                "user": user,
                "password": password,
                "autocommit": False,
            }
            if sslmode:
                connect_kwargs["sslmode"] = sslmode
            conn = psycopg.connect(**connect_kwargs)

        # Best-effort session search_path; queries also explicitly schema-qualify tables
        # so transaction-pooled connections (e.g., Neon/PgBouncer) remain deterministic.
        with conn.cursor() as cur:
            cur.execute(
                sql.SQL("SET search_path TO {}, public").format(sql.Identifier(schema))
            )
        conn.commit()
        return conn
    except psycopg.Error as exc:
        target = database_url.split("@")[-1] if database_url else f"{database}@{host}:{port}"
        raise RuntimeError(f"PostgreSQL connection failed for '{target}'") from exc


def ping_db() -> bool:
    """Verify database connectivity for /readyz checks."""
    conn = None
    try:
        conn = get_connection()
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()
        return True
    finally:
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
    """Run parameterized paginated PostgreSQL queries with schema & column whitelisting."""
    cfg = current_app.config if current_app else {}
    schema = _get_schema(cfg)
    table_sql = _qualified_table(table, schema)
    id_sql = sql.Identifier(_validate_ident(id_col, "id_col"))

    offset = (page - 1) * per_page
    conn = None
    try:
        conn = get_connection()
        with conn.cursor(row_factory=dict_row) as cur:
            if q:
                like = f"%{q}%"
                if field and allowed_fields and field in allowed_fields:
                    _validate_ident(field, "field")
                    where_sql = sql.SQL("{} ILIKE %s").format(sql.Identifier(field))
                    params: list[Any] = [like]
                else:
                    cols_sql = [
                        sql.SQL("{} ILIKE %s").format(sql.Identifier(_validate_ident(col, "column")))
                        for col in search_cols
                    ]
                    where_sql = sql.SQL(" OR ").join(cols_sql)
                    params = [like for _ in search_cols]

                cur.execute(
                    sql.SQL("SELECT COUNT(*) AS total FROM {} WHERE {}").format(table_sql, where_sql),
                    params,
                )
                total = int(cur.fetchone()["total"])

                cur.execute(
                    sql.SQL(
                        """
                        SELECT * FROM {}
                        WHERE {}
                        ORDER BY {} ASC
                        LIMIT %s OFFSET %s
                        """
                    ).format(table_sql, where_sql, id_sql),
                    [*params, per_page, offset],
                )
            else:
                cur.execute(sql.SQL("SELECT COUNT(*) AS total FROM {}").format(table_sql))
                total = int(cur.fetchone()["total"])

                cur.execute(
                    sql.SQL(
                        """
                        SELECT * FROM {}
                        ORDER BY {} ASC
                        LIMIT %s OFFSET %s
                        """
                    ).format(table_sql, id_sql),
                    [per_page, offset],
                )

            rows = cur.fetchall()
            return rows, total
    finally:
        if conn is not None:
            conn.close()


def insert_row(
    table: str,
    columns: tuple[str, ...],
    values: tuple[Any, ...],
    id_col: str = "id",
) -> int | None:
    """Insert a PostgreSQL row using RETURNING, explicit commit/rollback, and cleanup."""
    cfg = current_app.config if current_app else {}
    schema = _get_schema(cfg)
    table_sql = _qualified_table(table, schema)
    cols_sql = sql.SQL(", ").join(
        sql.Identifier(_validate_ident(col, "column")) for col in columns
    )
    placeholders = sql.SQL(", ").join(sql.Placeholder() for _ in columns)
    returning_sql = sql.Identifier(_validate_ident(id_col, "id_col"))

    conn = None
    try:
        conn = get_connection()
        with conn.cursor() as cur:
            query = sql.SQL(
                "INSERT INTO {} ({}) VALUES ({}) RETURNING {}"
            ).format(table_sql, cols_sql, placeholders, returning_sql)
            cur.execute(query, values)
            row = cur.fetchone()
        conn.commit()
        return row[0] if row else None
    except Exception:
        if conn is not None:
            conn.rollback()
        raise
    finally:
        if conn is not None:
            conn.close()

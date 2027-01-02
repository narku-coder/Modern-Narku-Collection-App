from typing import Any

from flask import Blueprint, current_app, jsonify, request
from psycopg import sql
from psycopg.rows import dict_row

from app.auth import require_role
from app.db import get_connection

items_bp = Blueprint("items", __name__)

RESOURCE_SPECS: dict[str, dict[str, Any]] = {
    "books": {
        "table": "booktable",
        "id_col": "book_id",
        "required_fields": ("title", "author"),
        "insert_cols": ("title", "author", "year_published", "publisher"),
        "search_cols": ("title", "author"),
        "allowed_fields": {"title", "author", "year_published", "publisher"},
        "default_field": "title",
    },
    "cds": {
        "table": "cdtable",
        "id_col": "cd_id",
        "required_fields": ("title", "artist"),
        "insert_cols": ("title", "artist", "year_released", "label"),
        "search_cols": ("title", "artist"),
        "allowed_fields": {"title", "artist", "year_released", "label"},
        "default_field": "title",
    },
    "board-games": {
        "table": "boardgames",
        "id_col": "board_game_id",
        "required_fields": ("title", "company"),
        "insert_cols": ("title", "company", "year_released", "category"),
        "search_cols": ("title", "company"),
        "allowed_fields": {"title", "company", "year_released", "category"},
        "default_field": "title",
    },
    "video-games": {
        "table": "videogames",
        "id_col": "game_id",
        "required_fields": ("title", "developer"),
        "insert_cols": ("title", "developer", "year_released", "genre"),
        "search_cols": ("title", "developer"),
        "allowed_fields": {"title", "developer", "year_released", "genre"},
        "default_field": "title",
    },
}


def _schema_ident() -> sql.Identifier:
    schema = str(current_app.config.get("DB_SCHEMA") or "sql381577").strip()
    return sql.Identifier(schema)


def _table_ident(table: str) -> sql.Composed:
    return sql.SQL("{}.{}").format(_schema_ident(), sql.Identifier(table))


def _parse_pagination() -> tuple[int | None, int | None, str | None]:
    default_per_page = current_app.config.get("DEFAULT_PER_PAGE", 25)
    max_per_page = current_app.config.get("MAX_PER_PAGE", 100)
    try:
        page = max(1, int(request.args.get("page", 1)))
        per_page = int(request.args.get("per_page", default_per_page))
    except ValueError:
        return None, None, "page and per_page must be integers"
    if not (1 <= per_page <= max_per_page):
        return None, None, f"per_page must be between 1 and {max_per_page}"
    return page, per_page, None


def _list_resource(resource_key: str):
    spec = RESOURCE_SPECS[resource_key]
    page, per_page, err = _parse_pagination()
    if err:
        return jsonify({"error": "validation_error", "message": err}), 400

    q = request.args.get("q", "").strip()
    requested_field = request.args.get("field", spec["default_field"]).strip()
    field = requested_field if requested_field in spec["allowed_fields"] else None
    offset = (page - 1) * per_page

    table_sql = _table_ident(spec["table"])
    id_sql = sql.Identifier(spec["id_col"])

    conn = None
    try:
        conn = get_connection()
        with conn.cursor(row_factory=dict_row) as cur:
            if q:
                like = f"%{q}%"
                if field:
                    where_sql = sql.SQL("{} ILIKE %s").format(sql.Identifier(field))
                    params: list[Any] = [like]
                else:
                    cols = spec["search_cols"]
                    where_sql = sql.SQL(" OR ").join(
                        sql.SQL("{} ILIKE %s").format(sql.Identifier(col)) for col in cols
                    )
                    params = [like for _ in cols]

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

        return (
            jsonify(
                {
                    "resource": resource_key,
                    "items": rows,
                    "meta": {
                        "page": page,
                        "per_page": per_page,
                        "total": total,
                        "query": q,
                        "field": field or "all",
                    },
                }
            ),
            200,
        )
    finally:
        if conn is not None:
            conn.close()


def _normalize_value(col: str, raw: Any) -> Any:
    if raw is None:
        return None
    if col.startswith("year_"):
        text = str(raw).strip()
        return int(text) if text else None
    text = str(raw).strip()
    return text if text else None


def _create_resource(resource_key: str):
    spec = RESOURCE_SPECS[resource_key]
    data = request.get_json(silent=True) or {}

    missing = [col for col in spec["required_fields"] if not str(data.get(col) or "").strip()]
    if missing:
        return (
            jsonify(
                {
                    "error": "validation_error",
                    "message": f"Missing required fields: {', '.join(missing)}",
                }
            ),
            422,
        )

    cols = spec["insert_cols"]
    values = tuple(_normalize_value(col, data.get(col)) for col in cols)

    table_sql = _table_ident(spec["table"])
    cols_sql = sql.SQL(", ").join(sql.Identifier(col) for col in cols)
    placeholders = sql.SQL(", ").join(sql.Placeholder() for _ in cols)
    id_sql = sql.Identifier(spec["id_col"])

    conn = None
    try:
        conn = get_connection()
        with conn.cursor() as cur:
            cur.execute(
                sql.SQL("INSERT INTO {} ({}) VALUES ({}) RETURNING {}").format(
                    table_sql, cols_sql, placeholders, id_sql
                ),
                values,
            )
            row = cur.fetchone()
        conn.commit()
        new_id = row[0] if row else None
        created = {col: val for col, val in zip(cols, values)}
        created[spec["id_col"]] = new_id
        created["id"] = new_id
        return jsonify(created), 201
    except Exception:
        if conn is not None:
            conn.rollback()
        raise
    finally:
        if conn is not None:
            conn.close()


@items_bp.route("/books", methods=["GET", "OPTIONS"])
@require_role("reader", "curator", "admin")
def books_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("books")


@items_bp.post("/books")
@require_role("curator", "admin")
def books_create():
    return _create_resource("books")


@items_bp.route("/cds", methods=["GET", "OPTIONS"])
@require_role("reader", "curator", "admin")
def cds_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("cds")


@items_bp.post("/cds")
@require_role("reader", "curator", "admin")
def cds_create():
    return _create_resource("cds")


@items_bp.route("/board-games", methods=["GET", "OPTIONS"])
@require_role("reader", "curator", "admin")
def board_games_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("board-games")


@items_bp.post("/board-games")
@require_role("reader", "curator", "admin")
def board_games_create():
    return _create_resource("board-games")


@items_bp.route("/video-games", methods=["GET", "OPTIONS"])
def video_games_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("video-games")


@items_bp.post("/video-games")
@require_role("curator", "admin")
def video_games_create():
    return _create_resource("video-games")

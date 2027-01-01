from typing import Any

from flask import Blueprint, current_app, jsonify, request

from app.auth import require_role
from app.db import get_connection

items_bp = Blueprint("items_v1", __name__)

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

    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True, buffered=True)

        if q:
            like = f"%{q}%"
            if field:
                where_sql = f"{field} ILIKE %s"
                params: tuple[Any, ...] = (like,)
            else:
                cols = spec["search_cols"]
                where_sql = " OR ".join(f"{col} ILIKE %s" for col in cols)
                params = tuple(like for _ in cols)

            cur.execute(
                f"SELECT COUNT(*) AS total FROM {spec['table']} WHERE {where_sql}",
                params,
            )
            total = cur.fetchone()["total"]

            cur.execute(
                f"""
                SELECT * FROM {spec['table']}
                WHERE {where_sql}
                ORDER BY {spec['id_col']} ASC
                LIMIT %s OFFSET %s
                """,
                params + (per_page, offset),
            )
        else:
            cur.execute(f"SELECT COUNT(*) AS total FROM {spec['table']}")
            total = cur.fetchone()["total"]

            cur.execute(
                f"""
                SELECT * FROM {spec['table']}
                ORDER BY {spec['id_col']} ASC
                LIMIT %s OFFSET %s
                """,
                (per_page, offset),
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
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()


def _create_resource(resource_key: str):
    spec = RESOURCE_SPECS[resource_key]
    data = request.get_json(silent=True) or {}

    missing = [col for col in spec["required_fields"] if not (str(data.get(col) or "").strip())]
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
    values = tuple(
        (str(data.get(col)).strip() if data.get(col) is not None and str(data.get(col)).strip() != "" else None)
        for col in cols
    )
    placeholders = ", ".join(["%s"] * len(cols))

    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(
            f"INSERT INTO {spec['table']} ({', '.join(cols)}) VALUES ({placeholders})",
            values,
        )
        conn.commit()
        new_id = getattr(cur, "lastrowid", None)
        created = {col: val for col, val in zip(cols, values)}
        created["id"] = new_id
        return jsonify(created), 201
    except Exception:
        if conn is not None:
            conn.rollback()
        raise
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()


@items_bp.route("/books", methods=["GET", "OPTIONS"])
def books_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("books")


@items_bp.post("/books")
@require_role("curator", "admin")
def books_create():
    return _create_resource("books")


@items_bp.route("/cds", methods=["GET", "OPTIONS"])
def cds_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("cds")


@items_bp.post("/cds")
@require_role("curator", "admin")
def cds_create():
    return _create_resource("cds")


@items_bp.route("/board-games", methods=["GET", "OPTIONS"])
def board_games_collection():
    if request.method == "OPTIONS":
        return ("", 204)
    return _list_resource("board-games")


@items_bp.post("/board-games")
@require_role("curator", "admin")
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


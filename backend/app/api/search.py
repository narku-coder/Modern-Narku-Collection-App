from flask import Blueprint, current_app, jsonify, request
from psycopg import sql
from psycopg.rows import dict_row

from app.auth import require_role
from app.db import get_connection

search_bp = Blueprint("search", __name__)

VALID_SCOPES = {"all", "books", "cds", "board_games", "video_games"}


def _table_ident(table: str) -> sql.Composed:
    schema = str(current_app.config.get("DB_SCHEMA") or "sql381577").strip()
    return sql.SQL("{}.{}").format(sql.Identifier(schema), sql.Identifier(table))


@search_bp.route("/search", methods=["GET", "OPTIONS"])
@require_role("reader", "curator", "admin")
def global_search():
    if request.method == "OPTIONS":
        return ("", 204)

    q = request.args.get("q", "").strip()
    scope = request.args.get("scope", "all").strip()
    if scope not in VALID_SCOPES:
        return (
            jsonify(
                {
                    "error": "validation_error",
                    "message": f"Invalid scope '{scope}'. Expected one of: {sorted(VALID_SCOPES)}",
                }
            ),
            400,
        )

    results = {
        "books": [],
        "cds": [],
        "board_games": [],
        "video_games": [],
    }

    if not q:
        return jsonify({"query": q, "scope": scope, "results": results}), 200

    like = f"%{q}%"
    conn = None
    try:
        conn = get_connection()
        with conn.cursor(row_factory=dict_row) as cur:
            if scope in ("all", "books"):
                cur.execute(
                    sql.SQL("SELECT book_id, title, author FROM {} WHERE title ILIKE %s").format(
                        _table_ident("booktable")
                    ),
                    (like,),
                )
                results["books"] = cur.fetchall()

            if scope in ("all", "cds"):
                cur.execute(
                    sql.SQL(
                        """
                        SELECT cd_id, title, artist
                        FROM {}
                        WHERE title ILIKE %s OR artist ILIKE %s
                        """
                    ).format(_table_ident("cdtable")),
                    (like, like),
                )
                results["cds"] = cur.fetchall()

            if scope in ("all", "board_games"):
                cur.execute(
                    sql.SQL("SELECT board_game_id, title, company FROM {} WHERE title ILIKE %s").format(
                        _table_ident("boardgames")
                    ),
                    (like,),
                )
                results["board_games"] = cur.fetchall()

            if scope in ("all", "video_games"):
                cur.execute(
                    sql.SQL("SELECT game_id, title, developer FROM {} WHERE title ILIKE %s").format(
                        _table_ident("videogames")
                    ),
                    (like,),
                )
                results["video_games"] = cur.fetchall()

        return jsonify({"query": q, "scope": scope, "results": results}), 200
    finally:
        if conn is not None:
            conn.close()

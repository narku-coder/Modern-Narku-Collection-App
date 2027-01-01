from flask import Blueprint, jsonify, request

from app.db import get_connection

search_bp = Blueprint("search_v1", __name__)

VALID_SCOPES = {"all", "books", "cds", "board_games", "video_games"}


@search_bp.route("/search", methods=["GET", "OPTIONS"])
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
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True, buffered=True)

        if scope in ("all", "books"):
            cur.execute(
                "SELECT book_id, title, author FROM booktable WHERE title ILIKE %s",
                (like,),
            )
            results["books"] = cur.fetchall()

        if scope in ("all", "cds"):
            cur.execute(
                """
                SELECT cd_id, title, artist
                FROM cdtable
                WHERE title ILIKE %s OR artist ILIKE %s
                """,
                (like, like),
            )
            results["cds"] = cur.fetchall()

        if scope in ("all", "board_games"):
            cur.execute(
                "SELECT board_game_id, title, company FROM boardgames WHERE title LIKE %s",
                (like,),
            )
            results["board_games"] = cur.fetchall()

        if scope in ("all", "video_games"):
            cur.execute(
                "SELECT game_id, title, developer FROM videogames WHERE title LIKE %s",
                (like,),
            )
            results["video_games"] = cur.fetchall()

        return jsonify({"query": q, "scope": scope, "results": results}), 200
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

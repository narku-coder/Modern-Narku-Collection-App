from flask import Blueprint, render_template, request

from app.db import get_connection

search_bp = Blueprint("web_search", __name__)


@search_bp.route("/search")
def global_search():
    q = request.args.get("q", "").strip()
    scope = request.args.get("scope", "all")

    books = []
    cds = []
    board_games = []
    video_games = []

    if not q:
        return render_template(
            "search_results.html",
            q=q,
            scope=scope,
            books=books,
            cds=cds,
            board_games=board_games,
            video_games=video_games,
        )

    like = f"%{q}%"
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True, buffered=True)

        if scope in ("all", "books"):
            cur.execute(
                "SELECT book_id, title, author FROM booktable WHERE title LIKE %s",
                (like,),
            )
            books = cur.fetchall()

        if scope in ("all", "cds"):
            cur.execute(
                """
                SELECT cd_id, title, artist
                FROM cdtable
                WHERE title LIKE %s OR artist LIKE %s
                """,
                (like, like),
            )
            cds = cur.fetchall()

        if scope in ("all", "board_games"):
            cur.execute(
                "SELECT board_game_id, title, company FROM boardgames WHERE title LIKE %s",
                (like,),
            )
            board_games = cur.fetchall()

        if scope in ("all", "video_games"):
            cur.execute(
                "SELECT game_id, title, developer FROM videogames WHERE title LIKE %s",
                (like,),
            )
            video_games = cur.fetchall()

        return render_template(
            "search_results.html",
            q=q,
            scope=scope,
            books=books,
            cds=cds,
            board_games=board_games,
            video_games=video_games,
        )
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

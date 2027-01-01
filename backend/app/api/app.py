from functools import wraps
import os
from flask import (
    Flask,
    Blueprint,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    url_for,
)
import jwt
from db import get_connection

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "narku_collect")
JWT_SECRET = os.getenv("JWT_SECRET", "change-me-in-env")
ALLOWED_ORIGINS = {
    o.strip()
    for o in os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
}

# ---------- CORS (Explicit Origin Allowlist for SPA) ----------

@app.after_request
def apply_cors_headers(response):
    origin = request.headers.get("Origin", "")
    if origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response

# ---------- HEALTH CHECKS ----------

@app.get("/healthz")
def healthz():
    return jsonify({"status": "ok"}), 200

@app.get("/readyz")
def readyz():
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("SELECT 1")
        cur.fetchone()
        return jsonify({"status": "ready"}), 200
    except Exception as exc:
        return jsonify({"status": "error", "detail": str(exc)}), 503
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

# ---------- SHARED DB & AUTH HELPERS ----------

def _parse_pagination(default_per_page=25, max_per_page=100):
    try:
        page = max(1, int(request.args.get("page", 1)))
        per_page = int(request.args.get("per_page", default_per_page))
    except ValueError:
        return None, None, "page and per_page must be integers"
    if not (1 <= per_page <= max_per_page):
        return None, None, f"per_page must be between 1 and {max_per_page}"
    return page, per_page, None

def require_role(*allowed_roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth_header = request.headers.get("Authorization", "")
            if not auth_header.startswith("Bearer "):
                return jsonify({"error": "unauthorized", "message": "Missing Bearer token"}), 401
            token = auth_header.removeprefix("Bearer ").strip()
            try:
                payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
            except jwt.PyJWTError:
                return jsonify({"error": "unauthorized", "message": "Invalid or expired token"}), 401
            role = payload.get("role", "reader")
            if allowed_roles and role not in allowed_roles:
                return jsonify({"error": "forbidden", "message": "Insufficient permissions"}), 403
            request.current_user = payload
            return fn(*args, **kwargs)
        return wrapper
    return decorator

def _fetch_paginated(table, id_col, search_cols, q, page, per_page, field=None, allowed_fields=None):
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
                params = (like,)
            else:
                where_sql = " OR ".join(f"{col} LIKE %s" for col in search_cols)
                params = tuple(like for _ in search_cols)

            cur.execute(f"SELECT COUNT(*) AS total FROM {table} WHERE {where_sql}", params)
            total = cur.fetchone()["total"]

            cur.execute(
                f"SELECT * FROM {table} WHERE {where_sql} ORDER BY {id_col} ASC LIMIT %s OFFSET %s",
                params + (per_page, offset),
            )
        else:
            cur.execute(f"SELECT COUNT(*) AS total FROM {table}")
            total = cur.fetchone()["total"]

            cur.execute(
                f"SELECT * FROM {table} ORDER BY {id_col} ASC LIMIT %s OFFSET %s",
                (per_page, offset),
            )

        rows = cur.fetchall()
        return rows, total
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

def _insert_row(table, columns, values):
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

# ---------- ORIGINAL HTML ROUTES (BACKWARD-COMPATIBLE) ----------

@app.route("/")
def index():
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True)

        cur.execute("SELECT COUNT(*) AS c FROM booktable")
        book_count = cur.fetchone()["c"]

        cur.execute("SELECT COUNT(*) AS c FROM cdtable")
        cd_count = cur.fetchone()["c"]

        cur.execute("SELECT COUNT(*) AS c FROM boardgames")
        board_game_count = cur.fetchone()["c"]

        cur.execute("SELECT COUNT(*) AS c FROM videogames")
        video_game_count = cur.fetchone()["c"]

        return render_template(
            "index.html",
            books_count=book_count,
            cds_count=cd_count,
            board_games_count=board_game_count,
            video_games_count=video_game_count,
        )
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

# ---------- BOOKS (HTML) ----------

@app.route("/books")
def books_list():
    q = request.args.get("q", "").strip()
    field = request.args.get("field", "title").strip()
    allowed = {"title", "author", "year_published", "publisher"}
    if field not in allowed:
        field = "title"

    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True)
        if q:
            cur.execute(f"SELECT * FROM booktable WHERE {field} LIKE %s", (f"%{q}%",))
        else:
            cur.execute("SELECT * FROM booktable")
        books = cur.fetchall()
        return render_template("books_list.html", books=books, q=q, field=field)
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

@app.route("/books/add", methods=["GET", "POST"])
def books_add():
    if request.method == "POST":
        title = request.form.get("title")
        author = request.form.get("author")
        year_published = request.form.get("year_published")
        publisher = request.form.get("publisher")
        _insert_row(
            "booktable",
            ("title", "author", "year_published", "publisher"),
            (title, author, year_published, publisher),
        )
        flash("Book added successfully.")
        return redirect(url_for("books_list"))
    return render_template("books_add.html")

# ---------- CDS (HTML) ----------

@app.route("/cds")
def cds_list():
    q = request.args.get("q", "").strip()
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True)
        if q:
            cur.execute(
                "SELECT * FROM cdtable WHERE title LIKE %s OR artist LIKE %s",
                (f"%{q}%", f"%{q}%"),
            )
        else:
            cur.execute("SELECT * FROM cdtable")
        cds = cur.fetchall()
        return render_template("cds_list.html", cds=cds, q=q)
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

@app.route("/cds/add", methods=["GET", "POST"])
def cds_add():
    if request.method == "POST":
        title = request.form.get("title")
        artist = request.form.get("artist")
        year_released = request.form.get("year_released")
        label = request.form.get("label")
        _insert_row(
            "cdtable",
            ("title", "artist", "year_released", "label"),
            (title, artist, year_released, label),
        )
        flash("Cd added successfully.")
        return redirect(url_for("cds_list"))
    return render_template("cds_add.html")

# ---------- BOARD GAMES (HTML) ----------

@app.route("/boardGames")
def board_games_list():
    q = request.args.get("q", "").strip()
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True)
        if q:
            cur.execute("SELECT * FROM boardgames WHERE title LIKE %s", (f"%{q}%",))
        else:
            cur.execute("SELECT * FROM boardgames")
        board_games = cur.fetchall()
        return render_template("board_games_list.html", board_games=board_games, q=q)
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

@app.route("/boardGames/add", methods=["GET", "POST"])
def board_games_add():
    if request.method == "POST":
        title = request.form.get("title")
        company = request.form.get("company")
        year_released = request.form.get("year_released")
        category = request.form.get("category")
        _insert_row(
            "boardgames",
            ("title", "company", "year_released", "category"),
            (title, company, year_released, category),
        )
        flash("Board Game added successfully.")
        return redirect(url_for("board_games_list"))
    return render_template("board_games_add.html")

# ---------- VIDEO GAMES (HTML) ----------

@app.route("/videoGames")
def video_games_list():
    q = request.args.get("q", "").strip()
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True)
        if q:
            cur.execute("SELECT * FROM videogames WHERE title LIKE %s", (f"%{q}%",))
        else:
            cur.execute("SELECT * FROM videogames")
        video_games = cur.fetchall()
        return render_template("video_games_list.html", video_games=video_games, q=q)
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

@app.route("/videoGames/add", methods=["GET", "POST"])
def video_games_add():
    if request.method == "POST":
        title = request.form.get("title")
        developer = request.form.get("developer")
        year_released = request.form.get("year_released")
        genre = request.form.get("genre")
        _insert_row(
            "videogames",
            ("title", "developer", "year_released", "genre"),
            (title, developer, year_released, genre),
        )
        flash("Video Game added successfully.")
        return redirect(url_for("video_games_list"))
    return render_template("video_games_add.html")

# ---------- GLOBAL SEARCH (HTML) ----------

@app.route("/search")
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

    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True, buffered=True)

        if scope in ("all", "books"):
            cur.execute("SELECT book_id, title, author FROM booktable WHERE title LIKE %s", (f"%{q}%",))
            books = cur.fetchall()

        if scope in ("all", "cds"):
            cur.execute(
                "SELECT cd_id, title, artist FROM cdtable WHERE title LIKE %s OR artist LIKE %s",
                (f"%{q}%", f"%{q}%"),
            )
            cds = cur.fetchall()

        if scope in ("all", "board_games"):
            cur.execute("SELECT board_game_id, title, company FROM boardgames WHERE title LIKE %s", (f"%{q}%",))
            board_games = cur.fetchall()

        if scope in ("all", "video_games"):
            cur.execute("SELECT game_id, title, developer FROM videogames WHERE title LIKE %s", (f"%{q}%",))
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

# ---------- NEW /api/v1 JSON BLUEPRINT ----------

api_v1 = Blueprint("api_v1", __name__, url_prefix="/api/v1")

@api_v1.route("/books", methods=["GET", "OPTIONS"])
def api_books():
    if request.method == "OPTIONS":
        return ("", 204)
    page, per_page, err = _parse_pagination()
    if err:
        return jsonify({"error": "validation_error", "message": err}), 400
    q = request.args.get("q", "").strip()
    field = request.args.get("field", "title").strip()
    allowed = {"title", "author", "year_published", "publisher"}
    rows, total = _fetch_paginated("booktable", "book_id", ["title", "author"], q, page, per_page, field, allowed)
    return jsonify({"items": rows, "meta": {"page": page, "per_page": per_page, "total": total}}), 200

@api_v1.post("/books")
@require_role("curator", "admin")
def api_books_create():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    author = (data.get("author") or "").strip()
    if not title or not author:
        return jsonify({"error": "validation_error", "message": "title and author are required"}), 422
    new_id = _insert_row(
        "booktable",
        ("title", "author", "year_published", "publisher"),
        (title, author, data.get("year_published"), (data.get("publisher") or "").strip() or None),
    )
    return jsonify({"id": new_id, "title": title, "author": author}), 201

@api_v1.route("/cds", methods=["GET", "OPTIONS"])
def api_cds():
    if request.method == "OPTIONS":
        return ("", 204)
    page, per_page, err = _parse_pagination()
    if err:
        return jsonify({"error": "validation_error", "message": err}), 400
    q = request.args.get("q", "").strip()
    rows, total = _fetch_paginated("cdtable", "cd_id", ["title", "artist"], q, page, per_page)
    return jsonify({"items": rows, "meta": {"page": page, "per_page": per_page, "total": total}}), 200

@api_v1.post("/cds")
@require_role("curator", "admin")
def api_cds_create():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    artist = (data.get("artist") or "").strip()
    if not title or not artist:
        return jsonify({"error": "validation_error", "message": "title and artist are required"}), 422
    new_id = _insert_row(
        "cdtable",
        ("title", "artist", "year_released", "label"),
        (title, artist, data.get("year_released"), (data.get("label") or "").strip() or None),
    )
    return jsonify({"id": new_id, "title": title, "artist": artist}), 201

@api_v1.route("/board-games", methods=["GET", "OPTIONS"])
def api_board_games():
    if request.method == "OPTIONS":
        return ("", 204)
    page, per_page, err = _parse_pagination()
    if err:
        return jsonify({"error": "validation_error", "message": err}), 400
    q = request.args.get("q", "").strip()
    rows, total = _fetch_paginated("boardgames", "board_game_id", ["title", "company"], q, page, per_page)
    return jsonify({"items": rows, "meta": {"page": page, "per_page": per_page, "total": total}}), 200

@api_v1.post("/board-games")
@require_role("curator", "admin")
def api_board_games_create():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    company = (data.get("company") or "").strip()
    if not title or not company:
        return jsonify({"error": "validation_error", "message": "title and company are required"}), 422
    new_id = _insert_row(
        "boardgames",
        ("title", "company", "year_released", "category"),
        (title, company, data.get("year_released"), (data.get("category") or "").strip() or None),
    )
    return jsonify({"id": new_id, "title": title, "company": company}), 201

@api_v1.route("/video-games", methods=["GET", "OPTIONS"])
def api_video_games():
    if request.method == "OPTIONS":
        return ("", 204)
    page, per_page, err = _parse_pagination()
    if err:
        return jsonify({"error": "validation_error", "message": err}), 400
    q = request.args.get("q", "").strip()
    rows, total = _fetch_paginated("videogames", "game_id", ["title", "developer"], q, page, per_page)
    return jsonify({"items": rows, "meta": {"page": page, "per_page": per_page, "total": total}}), 200

@api_v1.post("/video-games")
@require_role("curator", "admin")
def api_video_games_create():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    developer = (data.get("developer") or "").strip()
    if not title or not developer:
        return jsonify({"error": "validation_error", "message": "title and developer are required"}), 422
    new_id = _insert_row(
        "videogames",
        ("title", "developer", "year_released", "genre"),
        (title, developer, data.get("year_released"), (data.get("genre") or "").strip() or None),
    )
    return jsonify({"id": new_id, "title": title, "developer": developer}), 201

@api_v1.get("/search")
def api_search():
    q = request.args.get("q", "").strip()
    scope = request.args.get("scope", "all")
    if not q:
        return jsonify({"query": q, "scope": scope, "results": {"books": [], "cds": [], "board_games": [], "video_games": []}}), 200

    like = f"%{q}%"
    results = {"books": [], "cds": [], "board_games": [], "video_games": []}
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor(dictionary=True, buffered=True)

        if scope in ("all", "books"):
            cur.execute("SELECT book_id, title, author FROM booktable WHERE title LIKE %s", (like,))
            results["books"] = cur.fetchall()
        if scope in ("all", "cds"):
            cur.execute("SELECT cd_id, title, artist FROM cdtable WHERE title LIKE %s OR artist LIKE %s", (like, like))
            results["cds"] = cur.fetchall()
        if scope in ("all", "board_games"):
            cur.execute("SELECT board_game_id, title, company FROM boardgames WHERE title LIKE %s", (like,))
            results["board_games"] = cur.fetchall()
        if scope in ("all", "video_games"):
            cur.execute("SELECT game_id, title, developer FROM videogames WHERE title LIKE %s", (like,))
            results["video_games"] = cur.fetchall()

        return jsonify({"query": q, "scope": scope, "results": results}), 200
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()

app.register_blueprint(api_v1)

if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG", "false").lower() == "true")

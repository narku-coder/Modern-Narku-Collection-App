from flask import Blueprint, flash, redirect, render_template, request, url_for

from app.db import get_connection

catalog_bp = Blueprint("web_catalog", __name__)


def _insert_row(table: str, columns: tuple[str, ...], values: tuple[object, ...]) -> None:
    placeholders = ", ".join(["%s"] * len(columns))
    col_sql = ", ".join(columns)
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(f"INSERT INTO {table} ({col_sql}) VALUES ({placeholders})", values)
        conn.commit()
    except Exception:
        if conn is not None:
            conn.rollback()
        raise
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()


@catalog_bp.route("/")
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


# ---------- BOOKS ----------

@catalog_bp.route("/books")
def books_list():
    q = request.args.get("q", "").strip()
    field = request.args.get("field", "title").strip()
    allowed_fields = {"title", "author", "year_published", "publisher"}
    if field not in allowed_fields:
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


@catalog_bp.route("/books/add", methods=["GET", "POST"])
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
        return redirect(url_for("web_catalog.books_list"))
    return render_template("books_add.html")


# ---------- CDS ----------

@catalog_bp.route("/cds")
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


@catalog_bp.route("/cds/add", methods=["GET", "POST"])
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
        return redirect(url_for("web_catalog.cds_list"))
    return render_template("cds_add.html")


# ---------- BOARD GAMES ----------

@catalog_bp.route("/boardGames")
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


@catalog_bp.route("/boardGames/add", methods=["GET", "POST"])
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
        return redirect(url_for("web_catalog.board_games_list"))
    return render_template("board_games_add.html")


# ---------- VIDEO GAMES ----------

@catalog_bp.route("/videoGames")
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


@catalog_bp.route("/videoGames/add", methods=["GET", "POST"])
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
        return redirect(url_for("web_catalog.video_games_list"))
    return render_template("video_games_add.html")

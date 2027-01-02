import os


def _parse_origins(raw: str) -> set[str]:
    return {origin.strip() for origin in raw.split(",") if origin.strip()}


class Config:
    """Environment-driven configuration for Narku Collection App."""

    SECRET_KEY = os.getenv("FLASK_SECRET_KEY", "narku_collect")
    DEBUG = os.getenv("FLASK_DEBUG", "false").lower() == "true"

    # Auth / JWT settings
    JWT_SECRET = os.getenv("JWT_SECRET", "change-me-in-env")
    JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_ISSUER = os.getenv("JWT_ISSUER", "narku-collection-api")

    # CORS allowlist for the React/TypeScript SPA
    CORS_ALLOWED_ORIGINS = _parse_origins(
        os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173")
    )

    # Database connection settings (supports Postgres/Neon URL or MySQL fallback)
    DATABASE_URL = os.getenv("DATABASE_URL", "")
    DB_HOST = os.getenv("DB_HOST", "localhost")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))
    DB_NAME = os.getenv("DB_NAME", "")
    DB_USER = os.getenv("DB_USER", "")
    DB_PASSWORD = os.getenv("DB_PASSWORD", "")
    DB_SCHEMA = os.getenv("DB_SCHEMA", "sql3813577")

    # Pagination defaults
    DEFAULT_PER_PAGE = int(os.getenv("DEFAULT_PER_PAGE", "25"))
    MAX_PER_PAGE = int(os.getenv("MAX_PER_PAGE", "100"))

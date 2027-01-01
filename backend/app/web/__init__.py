from flask import Blueprint

from .catalog import catalog_bp
from .search import search_bp

web_bp = Blueprint("web", __name__)
web_bp.register_blueprint(catalog_bp)
web_bp.register_blueprint(search_bp)

__all__ = ["web_bp"]
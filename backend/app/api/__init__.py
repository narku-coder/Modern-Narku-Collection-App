from flask import Blueprint

from .items import items_bp
from .search import search_bp

api = Blueprint("api", __name__, url_prefix="/api")
api.register_blueprint(items_bp)
api.register_blueprint(search_bp)

__all__ = ["api"]

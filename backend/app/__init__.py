from flask import Flask, jsonify, request
from .api import api
from .config import Config
from .db import ping_db
from .web import web_bp

def create_app(config_class=Config):
    app = Flask(__name__, template_folder="../templates")
    app.config.from_object(config_class)
    @app.after_request
    def apply_cors_headers(response):
        origin = request.headers.get("Origin", "")
        if origin in app.config["CORS_ALLOWED_ORIGINS"]:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Vary"] = "Origin"
            response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        return response

    @app.get("/healthz")
    def healthz():
        return jsonify({"status": "ok"}), 200

    @app.get("/readyz")
    def readyz():
        ping_db()
        return jsonify({"status": "ready"}), 200

    app.register_blueprint(web_bp)
    app.register_blueprint(api)
    app.register_blueprint(auth.bp)
    return app

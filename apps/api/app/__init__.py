import os
from pathlib import Path
from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix
from app.config import build_config, build_engine_options, normalize_database_url
from app.extensions import db, migrate


def create_app(test_config: dict | None = None) -> Flask:
    # Load apps/api/.env before reading config so env overrides always apply.
    env_path = Path(__file__).resolve().parent.parent / ".env"
    load_dotenv(env_path)

    app = Flask(__name__)
    app.config.from_mapping(build_config())
    if test_config:
        app.config.update(test_config)

    app.config["SQLALCHEMY_DATABASE_URI"] = normalize_database_url(
        app.config.get("SQLALCHEMY_DATABASE_URI")
    )
    if not test_config or "SQLALCHEMY_ENGINE_OPTIONS" not in test_config:
        app.config["SQLALCHEMY_ENGINE_OPTIONS"] = build_engine_options(
            app.config["SQLALCHEMY_DATABASE_URI"],
            is_serverless=bool(os.getenv("VERCEL")),
        )

    if (
        os.getenv("FLASK_ENV") == "production"
        and not app.config.get("TESTING", False)
        and app.config.get("SECRET_KEY")
        in (
            "",
            "dev-secret-change-me",
            "change-me-in-production-clothes-shop",
        )
    ):
        raise RuntimeError("SECRET_KEY must be set to a strong value in production.")

    if os.getenv("FLASK_ENV") == "production" or os.getenv("VERCEL"):
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    db.init_app(app)
    migrate.init_app(app, db)
    from app import models  # noqa: F401
    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
    )

    from app.routes.admin_alerts import admin_alerts_bp
    from app.routes.admin_analytics import admin_analytics_bp
    from app.routes.admin_auth import admin_auth_bp
    from app.routes.admin_orders import admin_orders_bp
    from app.routes.admin_products import admin_products_bp
    from app.routes.customer_auth import customer_auth_bp
    from app.routes.health import health_bp
    from app.routes.newsletter import newsletter_bp
    from app.routes.orders import orders_bp
    from app.routes.products import products_bp
    from app.seed import register_cli

    app.register_blueprint(health_bp)
    app.register_blueprint(orders_bp)
    app.register_blueprint(products_bp)
    app.register_blueprint(newsletter_bp)
    app.register_blueprint(customer_auth_bp)
    app.register_blueprint(admin_auth_bp)
    app.register_blueprint(admin_products_bp)
    app.register_blueprint(admin_orders_bp)
    app.register_blueprint(admin_alerts_bp)
    app.register_blueprint(admin_analytics_bp)
    register_cli(app)

    @app.get("/")
    def api_root():
        return jsonify(
            {
                "service": "ClothesDev API",
                "status": "ok",
                "health": "/api/health",
            }
        )

    return app

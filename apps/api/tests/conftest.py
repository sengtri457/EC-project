import os
import pytest
from app import create_app
from app.extensions import db as _db
from app.routes import admin_auth, customer_auth, newsletter, orders


@pytest.fixture()
def app():
    admin_auth._LOGIN_ATTEMPTS.clear()
    customer_auth._LOGIN_ATTEMPTS.clear()
    orders._LOOKUP_ATTEMPTS.clear()
    newsletter._SUBSCRIBE_ATTEMPTS.clear()
    test_db_url = os.getenv("TEST_DATABASE_URL", "sqlite:///:memory:")
    application = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "test-secret",
            "SQLALCHEMY_DATABASE_URI": test_db_url,
            "KHQR_ALLOW_DEMO_CONFIRM": True,
            "ALLOW_DEMO_CARD_PAYMENT": True,
            "KHQR_EXPIRY_MINUTES": 30,
            "BAKONG_ACCOUNT_ID": "clothes_shop@aclb",
            "BAKONG_MERCHANT_NAME": "Clothes Shop",
            "BAKONG_MERCHANT_CITY": "Phnom Penh",
            "BAKONG_API_TOKEN": "",
            "APP_PUBLIC_URL": "",
            "TELEGRAM_BOT_TOKEN": "",
            "TELEGRAM_ADMIN_CHAT_IDS": [],
            "SUPABASE_URL": "",
            "SUPABASE_PUBLISHABLE_KEY": "",
            "SUPABASE_SECRET_KEY": "",
            "SUPABASE_ADMIN_ALERTS_TOPIC": "",
        }
    )
    with application.app_context():
        _db.create_all()
        yield application
        _db.session.remove()
        _db.drop_all()
    admin_auth._LOGIN_ATTEMPTS.clear()
    customer_auth._LOGIN_ATTEMPTS.clear()
    orders._LOOKUP_ATTEMPTS.clear()
    newsletter._SUBSCRIBE_ATTEMPTS.clear()


@pytest.fixture()
def client(app):
    return app.test_client()

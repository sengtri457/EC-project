from app.config import build_config


def test_build_config_parses_telegram_and_supabase_env(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "1001, 1002 ,")
    monkeypatch.delenv("TELEGRAM_ADMIN_CHAT_ID", raising=False)
    monkeypatch.setenv("APP_PUBLIC_URL", "https://clothesdev.example.com/")
    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co/")
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_ANON_KEY", "legacy-anon-token")
    monkeypatch.delenv("SUPABASE_SECRET_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "legacy-service-token")
    monkeypatch.setenv("SUPABASE_ADMIN_ALERTS_TOPIC", "custom-admin-topic")

    cfg = build_config()
    assert cfg["TELEGRAM_BOT_TOKEN"] == "123456:TEST_TOKEN"
    assert cfg["TELEGRAM_ADMIN_CHAT_IDS"] == ["1001", "1002"]
    assert cfg["APP_PUBLIC_URL"] == "https://clothesdev.example.com"
    assert cfg["SUPABASE_URL"] == "https://demo.supabase.co"
    assert cfg["SUPABASE_PUBLISHABLE_KEY"] == "legacy-anon-token"
    assert cfg["SUPABASE_SECRET_KEY"] == "legacy-service-token"
    assert cfg["SUPABASE_ADMIN_ALERTS_TOPIC"] == "custom-admin-topic"


def test_build_config_supports_single_chat_id_fallback(monkeypatch):
    monkeypatch.delenv("TELEGRAM_ADMIN_CHAT_IDS", raising=False)
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_ID", "999888")

    cfg = build_config()
    assert cfg["TELEGRAM_ADMIN_CHAT_IDS"] == ["999888"]

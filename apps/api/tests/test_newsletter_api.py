from app.extensions import db
from app.models import NewsletterSubscriber


def test_newsletter_validates_email_and_is_idempotent(app, client):
    for invalid in ("", "@", "name@host", "a b@example.com", None, 5):
        rejected = client.post("/api/newsletter", json={"email": invalid})
        assert rejected.status_code == 400
        assert rejected.get_json()["field"] == "email"

    created = client.post("/api/newsletter", json={"email": " Sophea@Example.com "})
    repeated = client.post("/api/newsletter", json={"email": "sophea@example.com"})
    assert created.status_code == 201
    assert repeated.status_code == 200
    assert repeated.get_json() == {"ok": True, "alreadySubscribed": True}
    assert [row.email for row in db.session.query(NewsletterSubscriber)] == [
        "sophea@example.com"
    ]


def test_newsletter_rejects_cross_origin_and_rate_limits(app, client):
    cross_origin = client.post(
        "/api/newsletter",
        json={"email": "sophea@example.com"},
        headers={"Origin": "https://evil.example"},
    )
    assert cross_origin.status_code == 403

    statuses = [
        client.post("/api/newsletter", json={"email": "sophea@example.com"}).status_code
        for _ in range(11)
    ]
    assert statuses[0] == 201
    assert statuses[-1] == 429

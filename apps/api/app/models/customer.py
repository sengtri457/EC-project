from datetime import datetime, timezone
from werkzeug.security import check_password_hash, generate_password_hash
from app.extensions import db


class Customer(db.Model):
    __tablename__ = "customers"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(160), nullable=False)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    phone = db.Column(db.String(40), nullable=False)
    telegram = db.Column(db.String(80), nullable=True)

    password_hash = db.Column(db.String(255), nullable=True)
    registered_at = db.Column(db.DateTime(timezone=True), nullable=True)
    default_city_province = db.Column(db.String(80), nullable=True)
    default_khan_district = db.Column(db.String(120), nullable=True)
    default_sangkat_commune = db.Column(db.String(120), nullable=True)
    default_street_address = db.Column(db.String(255), nullable=True)
    default_landmark = db.Column(db.String(255), nullable=True)

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    orders = db.relationship("Order", back_populates="customer")

    @property
    def has_account(self) -> bool:
        return bool(self.password_hash)

    def set_password(self, raw_password: str) -> None:
        self.password_hash = generate_password_hash(raw_password)

    def check_password(self, raw_password: str) -> bool:
        if not self.password_hash or not isinstance(raw_password, str):
            return False
        return check_password_hash(self.password_hash, raw_password)

    def to_dict(self, *, include_address: bool = False) -> dict:
        data = {
            "id": self.id,
            "name": self.full_name,
            "email": self.email,
            "phone": self.phone,
            "telegram": self.telegram,
        }
        if include_address:
            data["registeredAt"] = (
                self.registered_at.isoformat() if self.registered_at else None
            )
            has_any_address = any(
                (
                    self.default_city_province,
                    self.default_khan_district,
                    self.default_sangkat_commune,
                    self.default_street_address,
                    self.default_landmark,
                )
            )
            data["address"] = (
                {
                    "cityProvince": self.default_city_province or "Phnom Penh",
                    "khanDistrict": self.default_khan_district or "",
                    "sangkatCommune": self.default_sangkat_commune or "",
                    "streetAddress": self.default_street_address or "",
                    "landmark": self.default_landmark or "",
                    "country": "Cambodia",
                }
                if has_any_address
                else None
            )
        return data

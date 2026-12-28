import json
import os
from decimal import Decimal
from pathlib import Path
import click
from sqlalchemy import text
from app.extensions import db
from app.models import AdminUser, Capsule, Category, Product, ProductSize
from app.models.product import distribute_stock_across_sizes

SEED_DATA_PATH = Path(__file__).resolve().parent / "seed_data.json"


def _seed_admin() -> int:
    admin_email = os.getenv("ADMIN_EMAIL", "admin@clothes-shop.com").strip().lower()
    admin_password = os.getenv("ADMIN_PASSWORD", "Admin123!")
    admin_name = os.getenv("ADMIN_NAME", "Clothes Shop Admin")

    if db.session.query(AdminUser).filter_by(email=admin_email).first() is not None:
        return 0

    admin = AdminUser(email=admin_email, name=admin_name)
    admin.set_password(admin_password)
    db.session.add(admin)
    return 1


def _seed_categories(raw_categories: list[dict]) -> tuple[dict[str, Category], int]:
    categories_by_slug: dict[str, Category] = {
        cat.slug: cat for cat in db.session.query(Category).all()
    }
    created = 0

    for item in raw_categories:
        if item.get("parentSlug") is not None:
            continue
        slug = item["slug"]
        if slug in categories_by_slug:
            continue
        category = Category(name=item["name"], slug=slug, parent_id=None)
        db.session.add(category)
        categories_by_slug[slug] = category
        created += 1

    db.session.flush()

    for item in raw_categories:
        parent_slug = item.get("parentSlug")
        if parent_slug is None:
            continue
        slug = item["slug"]
        if slug in categories_by_slug:
            continue
        parent = categories_by_slug.get(parent_slug)
        category = Category(
            name=item["name"],
            slug=slug,
            parent_id=parent.id if parent is not None else None,
        )
        db.session.add(category)
        categories_by_slug[slug] = category
        created += 1

    db.session.flush()
    return categories_by_slug, created


def _seed_capsules(raw_capsules: list[dict]) -> tuple[dict[str, Capsule], dict[int, str], int]:
    capsules_by_slug: dict[str, Capsule] = {
        cap.slug: cap for cap in db.session.query(Capsule).all()
    }
    capsule_by_product_id: dict[int, str] = {}
    created = 0

    for idx, item in enumerate(raw_capsules):
        slug = item["slug"]
        for product_id in item.get("productIds", []):
            capsule_by_product_id[product_id] = slug
        if slug in capsules_by_slug:
            continue
        capsule = Capsule(
            slug=slug,
            name=item["name"],
            subtitle=item.get("subtitle"),
            badge=item.get("badge"),
            sort_order=int(item.get("sortOrder", idx)),
        )
        db.session.add(capsule)
        capsules_by_slug[slug] = capsule
        created += 1

    db.session.flush()
    return capsules_by_slug, capsule_by_product_id, created


def _seed_products(
    raw_products: list[dict],
    categories_by_slug: dict[str, Category],
    capsules_by_slug: dict[str, Capsule],
    capsule_by_product_id: dict[int, str],
) -> tuple[int, int]:
    created_products = 0
    created_sizes = 0

    for item in raw_products:
        slug = item.get("slug") or f"product-{item['id']}"
        product = db.session.get(Product, item["id"])
        if product is None:
            product = db.session.query(Product).filter_by(slug=slug).first()

        if product is None:
            category_slug = item.get("subcategory") or item.get("department")
            category = categories_by_slug.get(category_slug) if category_slug else None
            capsule_slug = capsule_by_product_id.get(item["id"]) or item.get("capsuleId")
            capsule = capsules_by_slug.get(capsule_slug) if capsule_slug else None

            product = Product(
                id=item["id"],
                slug=slug,
                title=item["title"],
                description=item.get("description", ""),
                price=Decimal(str(item["price"])),
                stock=int(item.get("stock", 0)),
                image_url=item["thumbnail"],
                status="active",
                category_id=category.id if category is not None else None,
                capsule_id=capsule.id if capsule is not None else None,
                audience=item.get("audience"),
                fabric=item.get("fabric"),
                image_width=item.get("imageWidth"),
                image_height=item.get("imageHeight"),
            )
            db.session.add(product)
            db.session.flush()
            created_products += 1

        existing_labels = {row.size_label for row in product.size_rows}
        next_sort = max((row.sort_order for row in product.size_rows), default=-1) + 1
        seen_labels: set[str] = set()
        pending_labels: list[str] = []

        for label in item.get("sizes", []):
            if label in existing_labels or label in seen_labels:
                continue
            seen_labels.add(label)
            pending_labels.append(label)

        if pending_labels:
            # Distribute total stock only on initial size creation to keep re-seeding idempotent.
            allocations = (
                distribute_stock_across_sizes(int(item.get("stock", 0)), len(pending_labels))
                if not existing_labels
                else [0] * len(pending_labels)
            )
            for label, size_stock in zip(pending_labels, allocations):
                product.size_rows.append(
                    ProductSize(size_label=label, stock=size_stock, sort_order=next_sort)
                )
                next_sort += 1
                created_sizes += 1

    return created_products, created_sizes


def _sync_postgres_sequences() -> None:
    if db.engine.dialect.name != "postgresql":
        return
    # Keep serial sequence aligned after explicit product ID inserts.
    db.session.execute(
        text(
            "SELECT setval(pg_get_serial_sequence('products', 'id'), "
            "COALESCE((SELECT MAX(id) FROM products), 1), true)"
        )
    )


def seed_database() -> dict[str, int]:
    with SEED_DATA_PATH.open("r", encoding="utf-8") as handle:
        data = json.load(handle)

    created_admins = _seed_admin()
    categories_by_slug, created_categories = _seed_categories(data.get("categories", []))
    capsules_by_slug, capsule_by_product_id, created_capsules = _seed_capsules(
        data.get("capsules", [])
    )
    created_products, created_sizes = _seed_products(
        data.get("products", []),
        categories_by_slug,
        capsules_by_slug,
        capsule_by_product_id,
    )

    db.session.commit()
    _sync_postgres_sequences()
    db.session.commit()

    return {
        "admins": created_admins,
        "categories": created_categories,
        "capsules": created_capsules,
        "products": created_products,
        "product_sizes": created_sizes,
    }


def register_cli(app) -> None:
    @app.cli.command("seed")
    def seed_command():
        """Seed default admin account and normalized catalog records."""
        counts = seed_database()
        click.echo(
            "Seed complete: "
            f"{counts['admins']} admin(s), "
            f"{counts['categories']} category(ies), "
            f"{counts['capsules']} capsule(s), "
            f"{counts['products']} product(s), "
            f"{counts['product_sizes']} size(s) added."
        )

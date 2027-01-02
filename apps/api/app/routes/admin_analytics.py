from datetime import datetime, timedelta, timezone
from decimal import Decimal
from flask import Blueprint, jsonify, request
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import selectinload
from app.extensions import db
from app.models import Order, OrderItem, Payment, Product, ProductSize
from app.routes.admin_auth import admin_required
from app.services.orders import expire_stale_khqr_orders

admin_analytics_bp = Blueprint(
    "admin_analytics", __name__, url_prefix="/api/admin/analytics"
)

# Cambodia observes ICT (UTC+7) year-round with no daylight saving transitions.
PHNOM_PENH_TZ = timezone(timedelta(hours=7))
RANGE_DAYS = {"7d": 7, "30d": 30, "90d": 90}
DEFAULT_RANGE = "30d"
DEFAULT_LOW_STOCK_THRESHOLD = 5
TOP_PRODUCTS_LIMIT = 5
RECENT_ORDERS_LIMIT = 5
LOW_STOCK_ITEMS_LIMIT = 6


def _to_utc(value: datetime | str | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    else:
        parsed = value
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _money_float(value: Decimal | int | float | None) -> float:
    return round(float(value or 0), 2)


def _build_top_products(paid_order_ids: list[int]) -> list[dict]:
    if not paid_order_ids:
        return []

    live_rows = (
        db.session.query(
            OrderItem.product_id,
            Product.title,
            Product.image_url,
            Product.stock,
            func.coalesce(func.sum(OrderItem.quantity), 0),
            func.count(func.distinct(OrderItem.order_id)),
            func.coalesce(func.sum(OrderItem.line_total), 0),
        )
        .outerjoin(Product, OrderItem.product_id == Product.id)
        .filter(
            OrderItem.order_id.in_(paid_order_ids),
            OrderItem.product_id.is_not(None),
        )
        .group_by(
            OrderItem.product_id,
            Product.title,
            Product.image_url,
            Product.stock,
        )
        .all()
    )

    deleted_rows = (
        db.session.query(
            OrderItem.product_name,
            OrderItem.product_thumbnail,
            func.coalesce(func.sum(OrderItem.quantity), 0),
            func.count(func.distinct(OrderItem.order_id)),
            func.coalesce(func.sum(OrderItem.line_total), 0),
        )
        .filter(
            OrderItem.order_id.in_(paid_order_ids),
            OrderItem.product_id.is_(None),
        )
        .group_by(OrderItem.product_name, OrderItem.product_thumbnail)
        .all()
    )

    combined: list[dict] = []
    for product_id, title, image_url, stock, units, order_count, revenue in live_rows:
        combined.append(
            {
                "productId": int(product_id),
                "title": title or f"Product #{product_id}",
                "thumbnail": image_url or "",
                "unitsSold": int(units or 0),
                "orderCount": int(order_count or 0),
                "grossRevenue": _money_float(revenue),
                "currentStock": int(stock) if stock is not None else None,
            }
        )

    for product_name, thumbnail, units, order_count, revenue in deleted_rows:
        combined.append(
            {
                "productId": None,
                "title": product_name or "Deleted product",
                "thumbnail": thumbnail or "",
                "unitsSold": int(units or 0),
                "orderCount": int(order_count or 0),
                "grossRevenue": _money_float(revenue),
                "currentStock": None,
            }
        )

    combined.sort(
        key=lambda row: (-row["grossRevenue"], -row["unitsSold"], row["title"].lower())
    )
    return combined[:TOP_PRODUCTS_LIMIT]


@admin_analytics_bp.get("/dashboard")
@admin_required
def get_admin_dashboard():
    expire_stale_khqr_orders()

    range_key = (request.args.get("range") or DEFAULT_RANGE).strip().lower()
    if range_key not in RANGE_DAYS:
        return jsonify({"error": "range must be one of: 7d, 30d, 90d."}), 400

    raw_threshold = (
        request.args.get("low_stock_threshold") or str(DEFAULT_LOW_STOCK_THRESHOLD)
    ).strip()
    try:
        threshold = int(raw_threshold)
    except ValueError:
        return (
            jsonify(
                {"error": "low_stock_threshold must be an integer between 1 and 100."}
            ),
            400,
        )
    if threshold < 1 or threshold > 100:
        return (
            jsonify(
                {"error": "low_stock_threshold must be an integer between 1 and 100."}
            ),
            400,
        )

    status_rows = (
        db.session.query(Order.status, func.count(Order.id))
        .group_by(Order.status)
        .all()
    )
    status_counts = {status: int(count) for status, count in status_rows}
    total_orders = sum(status_counts.values())

    paid_orders_query = db.session.query(Order).filter(
        Order.status != "cancelled",
        Order.payments.any(Payment.status == "paid"),
    )
    paid_revenue = _money_float(
        paid_orders_query.with_entities(func.coalesce(func.sum(Order.total), 0)).scalar()
    )
    paid_order_count = paid_orders_query.count()

    unpaid_cod_query = db.session.query(Order).filter(
        Order.status.in_(("processing", "shipped")),
        Order.payments.any(and_(Payment.method == "cod", Payment.status == "pending")),
    )
    unpaid_cod_total = _money_float(
        unpaid_cod_query.with_entities(func.coalesce(func.sum(Order.total), 0)).scalar()
    )
    unpaid_cod_count = unpaid_cod_query.count()

    refunded_amount = _money_float(
        db.session.query(func.coalesce(func.sum(Order.total), 0))
        .filter(
            Order.status == "cancelled",
            Order.payments.any(Payment.status == "refunded"),
        )
        .scalar()
    )

    active_products = db.session.query(Product).filter_by(status="active").count()
    inactive_products = db.session.query(Product).filter_by(status="inactive").count()
    out_of_stock_products = (
        db.session.query(Product)
        .filter(Product.status == "active", Product.stock == 0)
        .count()
    )
    low_stock_filter = and_(
        Product.status == "active",
        or_(
            Product.stock <= threshold,
            Product.size_rows.any(ProductSize.stock <= threshold),
        ),
    )
    low_stock_products = db.session.query(Product).filter(low_stock_filter).count()
    low_stock_sizes = (
        db.session.query(ProductSize)
        .join(Product, ProductSize.product_id == Product.id)
        .filter(Product.status == "active", ProductSize.stock <= threshold)
        .count()
    )

    days = RANGE_DAYS[range_key]
    end_date = datetime.now(PHNOM_PENH_TZ).date()
    start_date = end_date - timedelta(days=days - 1)
    window_start_utc = datetime(
        start_date.year, start_date.month, start_date.day, tzinfo=PHNOM_PENH_TZ
    ).astimezone(timezone.utc)
    window_end_utc = datetime(
        end_date.year,
        end_date.month,
        end_date.day,
        23,
        59,
        59,
        999999,
        tzinfo=PHNOM_PENH_TZ,
    ).astimezone(timezone.utc)

    buckets: dict[str, dict] = {}
    for offset in range(days):
        day = start_date + timedelta(days=offset)
        key = day.isoformat()
        buckets[key] = {"date": key, "revenue": 0.0, "orders": 0}

    recognized_rows = (
        db.session.query(
            Order.id,
            Order.total,
            Order.created_at,
            func.coalesce(func.max(Payment.paid_at), Order.created_at),
        )
        .join(Payment, Payment.order_id == Order.id)
        .filter(Order.status != "cancelled", Payment.status == "paid")
        .group_by(Order.id, Order.total, Order.created_at)
        .all()
    )

    window_paid_order_ids: list[int] = []
    for order_id, total, created_at, recognized_raw in recognized_rows:
        recognized_utc = _to_utc(recognized_raw) or _to_utc(created_at)
        if recognized_utc is None:
            continue
        if recognized_utc < window_start_utc or recognized_utc > window_end_utc:
            continue
        day_key = recognized_utc.astimezone(PHNOM_PENH_TZ).date().isoformat()
        if day_key not in buckets:
            continue
        buckets[day_key]["revenue"] = round(
            buckets[day_key]["revenue"] + float(total or 0), 2
        )
        buckets[day_key]["orders"] += 1
        window_paid_order_ids.append(int(order_id))

    daily_sales = [buckets[(start_date + timedelta(days=i)).isoformat()] for i in range(days)]
    period_revenue = round(sum(point["revenue"] for point in daily_sales), 2)
    period_orders = sum(point["orders"] for point in daily_sales)
    average_order_value = (
        round(period_revenue / period_orders, 2) if period_orders > 0 else 0.0
    )

    recent_orders = (
        db.session.query(Order)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(RECENT_ORDERS_LIMIT)
        .all()
    )

    low_stock_rows = (
        db.session.query(Product)
        .options(selectinload(Product.category_rel), selectinload(Product.size_rows))
        .filter(low_stock_filter)
        .order_by(Product.stock.asc(), Product.id.asc())
        .limit(LOW_STOCK_ITEMS_LIMIT)
        .all()
    )
    low_stock_items = [
        {
            "id": product.id,
            "title": product.title,
            "thumbnail": product.image_url,
            "stock": product.stock,
            "category": product.category_rel.name if product.category_rel else None,
            "lowSizes": [
                {"sizeLabel": row.size_label, "stock": row.stock}
                for row in product.size_rows
                if row.stock <= threshold
            ],
        }
        for product in low_stock_rows
    ]

    return (
        jsonify(
            {
                "summary": {
                    "paidRevenue": paid_revenue,
                    "paidOrders": paid_order_count,
                    "totalOrders": total_orders,
                    "pendingPaymentOrders": status_counts.get("pending_payment", 0),
                    "processingOrders": status_counts.get("processing", 0),
                    "shippedOrders": status_counts.get("shipped", 0),
                    "deliveredOrders": status_counts.get("delivered", 0),
                    "cancelledOrders": status_counts.get("cancelled", 0),
                    "unpaidCodTotal": unpaid_cod_total,
                    "unpaidCodCount": unpaid_cod_count,
                    "refundedAmount": refunded_amount,
                    "activeProducts": active_products,
                    "inactiveProducts": inactive_products,
                    "lowStockProducts": low_stock_products,
                    "lowStockSizes": low_stock_sizes,
                    "outOfStockProducts": out_of_stock_products,
                    "lowStockThreshold": threshold,
                },
                "sales": {
                    "range": range_key,
                    "from": start_date.isoformat(),
                    "to": end_date.isoformat(),
                    "timezone": "Asia/Phnom_Penh",
                    "grossRevenue": period_revenue,
                    "paidOrders": period_orders,
                    "averageOrderValue": average_order_value,
                    "dailySales": daily_sales,
                },
                "recentOrders": [order.to_dict() for order in recent_orders],
                "topProducts": _build_top_products(window_paid_order_ids),
                "lowStockItems": low_stock_items,
            }
        ),
        200,
    )

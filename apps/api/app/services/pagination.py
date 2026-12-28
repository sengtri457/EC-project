from collections.abc import Mapping
from typing import Any


def paginate_query(query: Any, args: Mapping[str, Any]) -> tuple[list[Any], dict[str, int]]:
    has_paging = any(key in args for key in ("page", "per_page", "perPage"))
    if not has_paging:
        items = query.all()
        total = len(items)
        return items, {
            "total": total,
            "page": 1,
            "perPage": total,
            "pages": 1 if total > 0 else 0,
        }

    raw_page = str(args.get("page", "1")).strip() or "1"
    raw_per_page = str(
        args.get("per_page") or args.get("perPage") or "20"
    ).strip() or "20"
    try:
        page = int(raw_page)
        per_page = int(raw_per_page)
    except ValueError as exc:
        raise ValueError("page and per_page must be integers.") from exc

    page = max(1, page)
    per_page = max(1, min(100, per_page))

    total = query.count()
    pages = (total + per_page - 1) // per_page if total > 0 else 0
    items = query.offset((page - 1) * per_page).limit(per_page).all()

    return items, {
        "total": total,
        "page": page,
        "perPage": per_page,
        "pages": pages,
    }

# Database Schema & ERD (3NF)

Clothes™ Shop uses PostgreSQL 18 with SQLAlchemy and Alembic migrations (`apps/api/migrations/`). The schema is normalized to Third Normal Form (3NF) across 9 application tables (plus Alembic's `alembic_version` tracking table).

## Entity-Relationship Diagram

```mermaid
erDiagram
    admin_users {
        int id PK
        varchar email UK
        varchar name
        varchar password_hash
        timestamptz created_at
    }

    categories {
        int id PK
        int parent_id FK "nullable, self-ref"
        varchar name
        varchar slug UK
        timestamptz created_at
    }

    capsules {
        int id PK
        varchar slug UK
        varchar name
        varchar subtitle "nullable"
        varchar badge "nullable"
        int sort_order
        timestamptz created_at
    }

    products {
        int id PK
        varchar slug UK "nullable"
        varchar title
        text description
        numeric price "CHECK >= 0"
        int stock "CHECK >= 0"
        varchar image_url
        varchar status "active | inactive"
        int category_id FK "nullable"
        int capsule_id FK "nullable"
        varchar audience "nullable"
        varchar fabric "nullable"
        int image_width "nullable"
        int image_height "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    product_sizes {
        int id PK
        int product_id FK
        varchar size_label "UK(product_id, size_label)"
        int sort_order "CHECK >= 0"
    }

    customers {
        int id PK
        varchar full_name
        varchar email UK
        varchar phone
        varchar telegram "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    orders {
        int id PK
        varchar order_code UK
        varchar tracking_number
        int customer_id FK "ON DELETE RESTRICT"
        varchar recipient_name
        varchar recipient_email
        varchar recipient_phone
        varchar recipient_telegram "nullable"
        text shipping_address
        varchar city_province
        varchar khan_district "nullable"
        varchar sangkat_commune "nullable"
        varchar street_address
        varchar landmark "nullable"
        text order_notes "nullable"
        varchar shipping_method
        varchar status "CHECK enum"
        numeric subtotal "CHECK >= 0"
        numeric shipping_cost "CHECK >= 0"
        numeric tax "CHECK >= 0"
        numeric total "CHECK >= 0"
        int total_khr "CHECK >= 0"
        timestamptz created_at
    }

    order_items {
        int id PK
        int order_id FK "ON DELETE CASCADE"
        int product_id FK "nullable, ON DELETE SET NULL"
        varchar product_name
        varchar product_thumbnail
        numeric unit_price "CHECK >= 0"
        int quantity "CHECK > 0"
        numeric line_total "CHECK >= 0"
    }

    payments {
        int id PK
        int order_id FK "ON DELETE CASCADE"
        varchar method "khqr | cod | card"
        varchar provider
        varchar status "pending | paid | failed | expired | refunded"
        numeric amount_usd "CHECK >= 0"
        int amount_khr "CHECK >= 0"
        varchar currency "USD | KHR"
        text khqr_payload "nullable"
        varchar khqr_md5 "nullable"
        varchar external_ref "nullable"
        timestamptz paid_at "nullable"
        timestamptz created_at
    }

    categories ||--o{ categories : "parent of"
    categories ||--o{ products : "classifies"
    capsules ||--o{ products : "groups"
    products ||--o{ product_sizes : "available in"
    products ||--o{ order_items : "referenced by"
    customers ||--o{ orders : "places"
    orders ||--|{ order_items : "contains"
    orders ||--o{ payments : "paid by"
```

## Normalization Summary

- **1NF (Atomic values, no repeating groups):** Replaced the `products.sizes` JSON array with the dedicated `product_sizes` table enforcing `UNIQUE(product_id, size_label)`.
- **2NF (No partial dependencies):** Every non-key attribute depends on the full primary key. Line-item pricing (`unit_price`, `quantity`, `line_total`) lives in `order_items`, and size ordering lives in `product_sizes`.
- **3NF (No transitive dependencies):**
  - `categories` eliminates repeated `category`, `department`, and `subcategory` text columns from `products`.
  - `capsules` eliminates repeated capsule slug metadata from `products`.
  - `customers` deduplicates customer identity by `email` instead of duplicating profiles across `orders`.
  - `payments` isolates KHQR, cash-on-delivery, and card attempts from `orders`, allowing expired or retried KHQR payments without overwriting order records.

## Intentional Historical Snapshots

Two sets of fields are deliberately duplicated at checkout time to preserve accurate historical receipts:

- `orders.recipient_*` and shipping address fields freeze the delivery details at the time the order was placed, even if the customer updates their profile in `customers`.
- `order_items.product_name`, `product_thumbnail`, and `unit_price` freeze the purchased item metadata, so editing a price or deleting a product (`ON DELETE SET NULL`) never corrupts past orders.

## Referential Integrity & Check Constraints

| Table | Constraint / Action | Purpose |
| --- | --- | --- |
| `categories.parent_id` | `ON DELETE SET NULL` | Prevents deleting a department from removing child categories. |
| `products.category_id`, `products.capsule_id` | `ON DELETE SET NULL` | Keeps catalog records intact if taxonomy rows are removed. |
| `products` | `CHECK price >= 0`, `stock >= 0`, `status IN ('active', 'inactive')` | Blocks invalid pricing, negative stock, and unknown statuses. |
| `product_sizes` | `ON DELETE CASCADE`, `UNIQUE(product_id, size_label)`, `CHECK sort_order >= 0` | Removes orphaned sizes and prevents duplicate labels per product. |
| `orders.customer_id` | `ON DELETE RESTRICT` | Prevents accidental deletion of customers with order history. |
| `orders` | `CHECK status IN (...)`, non-negative monetary columns | Protects order lifecycle and total invariants. |
| `order_items.order_id` | `ON DELETE CASCADE` | Cleans up line items if an order row is deleted. |
| `order_items.product_id` | `ON DELETE SET NULL` | Preserves order history when a product is deleted. |
| `order_items` | `CHECK unit_price >= 0`, `quantity > 0`, `line_total >= 0` | Prevents zero-quantity or negative-value line items. |
| `payments.order_id` | `ON DELETE CASCADE` | Keeps payment attempts tied to their parent order. |
| `payments` | `CHECK method/status/currency IN (...)`, non-negative amounts | Validates Bakong KHQR, COD, and card transaction records. |

## Migration History

1. `f097c706b1b0`: Initial 4-table schema (`admin_users`, `products`, `orders`, `order_items`).
2. `8aa02a0aec35`: 3NF normalization adding `categories`, `capsules`, `product_sizes`, `customers`, `payments`, and `CHECK`/FK constraints.

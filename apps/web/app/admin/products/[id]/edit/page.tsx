"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import AdminProductForm from "@/components/admin/AdminProductForm";
import { ApiError, adminGetProduct } from "@/lib/api";
import type { Product } from "@/types";

export default function AdminEditProductPage() {
  const params = useParams<{ id: string }>();
  const productId = Number.parseInt(params.id || "", 10);
  const isValidId = Number.isInteger(productId) && productId > 0;

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(isValidId);
  const [error, setError] = useState<string | null>(
    isValidId ? null : "Invalid product ID."
  );

  const loadProduct = useCallback(async () => {
    if (!isValidId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await adminGetProduct(productId);
      setProduct(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError("Product not found.");
      } else {
        setError(
          err instanceof Error ? err.message : "Failed to load product."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [isValidId, productId]);

  useEffect(() => {
    if (!isValidId) return;
    let cancelled = false;
    adminGetProduct(productId)
      .then((data) => {
        if (cancelled) return;
        setProduct(data);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setError("Product not found.");
        } else {
          setError(
            err instanceof Error ? err.message : "Failed to load product."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isValidId, productId]);

  return (
    <div className="space-y-6">
      <div className="border-b-2 border-ink pb-5">
        <Link
          href="/admin/products"
          className="text-xs font-mono uppercase tracking-wider text-ink-soft hover:text-ink transition-colors"
        >
          ← Back to Products
        </Link>
        <h1 className="type-display mt-3 text-3xl sm:text-4xl text-ink">
          Edit Product {isValidId ? `#${productId}` : ""}
        </h1>
      </div>

      {loading ? (
        <div className="border border-border bg-paper p-10 text-center text-xs font-mono text-ink-soft">
          Loading product record...
        </div>
      ) : error || !product ? (
        <div
          role="alert"
          className="border border-error/40 bg-paper p-8 text-center"
        >
          <p className="type-label text-xs tracking-widest text-error">
            {error || "Product not found."}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {isValidId && error !== "Product not found." && (
              <button
                type="button"
                onClick={loadProduct}
                className="type-label px-5 py-2.5 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors cursor-pointer"
              >
                Retry
              </button>
            )}
            <Link
              href="/admin/products"
              className="type-label px-5 py-2.5 border border-border-strong text-ink text-xs tracking-wider hover:border-ink transition-colors"
            >
              Return to Products
            </Link>
          </div>
        </div>
      ) : (
        <AdminProductForm
          key={product.id}
          mode="edit"
          initialProduct={product}
        />
      )}
    </div>
  );
}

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
    <div className="space-y-6 pb-6">
      <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs sm:p-6">
        <Link
          href="/admin/products"
          className="text-xs font-semibold text-neutral-600 transition-colors hover:text-neutral-900"
        >
          ← Back to Products
        </Link>
        <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
          Edit Product {isValidId ? `#${productId}` : ""}
        </h1>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-10 text-center text-xs text-neutral-500 shadow-xs">
          Loading product record...
        </div>
      ) : error || !product ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs"
        >
          <p className="text-xs font-bold uppercase tracking-widest text-red-700">
            {error || "Product not found."}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {isValidId && error !== "Product not found." && (
              <button
                type="button"
                onClick={loadProduct}
                className="min-h-11 rounded-xl bg-[#0E0E12] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#944434] cursor-pointer"
              >
                Retry
              </button>
            )}
            <Link
              href="/admin/products"
              className="inline-flex min-h-11 items-center rounded-xl border border-neutral-300 bg-white px-5 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50"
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

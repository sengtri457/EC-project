"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApiError,
  adminCreateProduct,
  adminGetTaxonomies,
  adminUpdateProduct,
} from "@/lib/api";
import { FieldError, fieldErrorProps } from "@/components/FieldError";
import {
  distributeStock,
  findDuplicateSize,
  parseSizeLabels,
  parseStockInput,
} from "@/lib/sizeStock";
import type {
  AdminTaxonomiesResponse,
  Audience,
  Product,
  ProductStatus,
} from "@/types";

interface AdminProductFormProps {
  mode: "create" | "edit";
  initialProduct?: Product;
}

type FormErrors = Partial<
  Record<
    "name" | "description" | "price" | "stock" | "image_url" | "sizes",
    string
  >
>;

// Upper bound of the Numeric(10, 2) price column.
const MAX_PRICE = 99999999.99;

export default function AdminProductForm({
  mode,
  initialProduct,
}: AdminProductFormProps) {
  const router = useRouter();

  const [name, setName] = useState(
    initialProduct?.title || initialProduct?.name || ""
  );
  const [description, setDescription] = useState(
    initialProduct?.description || ""
  );
  const [price, setPrice] = useState(
    initialProduct !== undefined ? String(initialProduct.price) : ""
  );
  const [stock, setStock] = useState(
    initialProduct !== undefined ? String(initialProduct.stock) : "0"
  );
  const [imageUrl, setImageUrl] = useState(
    initialProduct?.image_url || initialProduct?.thumbnail || ""
  );
  const [status, setStatus] = useState<ProductStatus>(
    initialProduct?.status || "active"
  );

  const [audience, setAudience] = useState<Audience>(
    initialProduct?.audience || "unisex"
  );
  const [department, setDepartment] = useState(
    initialProduct?.department && initialProduct.department !== "all"
      ? initialProduct.department
      : ""
  );
  const [subcategory, setSubcategory] = useState(
    initialProduct?.subcategory && initialProduct.subcategory !== "all"
      ? initialProduct.subcategory
      : ""
  );
  const [capsuleId, setCapsuleId] = useState(initialProduct?.capsuleId || "");
  const [fabric, setFabric] = useState(initialProduct?.fabric || "");
  const [sizesInput, setSizesInput] = useState(
    (initialProduct?.sizes || []).join(", ")
  );
  const [sizeStockInputs, setSizeStockInputs] = useState<Record<string, string>>(
    () => {
      const next: Record<string, string> = {};
      if (initialProduct?.sizeStock) {
        for (const [label, qty] of Object.entries(initialProduct.sizeStock)) {
          next[label] = String(qty);
        }
      }
      return next;
    }
  );
  // Starts on for products with saved sizes, so saving never redistributes their stock.
  const [sizeStockDirty, setSizeStockDirty] = useState(
    Object.keys(initialProduct?.sizeStock ?? {}).length > 0
  );
  const [sizeStockErrors, setSizeStockErrors] = useState<
    Record<string, string>
  >({});
  const [metadataOpen, setMetadataOpen] = useState(
    Boolean(initialProduct?.sizes?.length)
  );
  const [acceptedImageUrl, setAcceptedImageUrl] = useState<string | null>(null);

  const [previewFailedUrl, setPreviewFailedUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [taxonomies, setTaxonomies] = useState<AdminTaxonomiesResponse | null>(
    null
  );
  const [taxonomiesLoading, setTaxonomiesLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    adminGetTaxonomies()
      .then((data) => {
        if (!cancelled) {
          setTaxonomies(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTaxonomies(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setTaxonomiesLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const departmentOptions = taxonomies
    ? taxonomies.categories.filter((cat) => cat.parentId === null)
    : [];
  const subcategoryOptions = taxonomies
    ? taxonomies.categories.filter(
        (cat) =>
          cat.parentId !== null &&
          (!department || cat.parentSlug === department)
      )
    : [];
  const capsuleOptions = taxonomies ? taxonomies.capsules : [];

  const trimmedImageUrl = imageUrl.trim();
  const hasValidPreviewPrefix =
    trimmedImageUrl.startsWith("/") ||
    trimmedImageUrl.startsWith("http://") ||
    trimmedImageUrl.startsWith("https://");
  const showPreviewError =
    Boolean(trimmedImageUrl) &&
    hasValidPreviewPrefix &&
    previewFailedUrl === trimmedImageUrl;

  const sizeLabels = parseSizeLabels(sizesInput);
  const usesSizeStock = sizeStockDirty && sizeLabels.length > 0;
  const displayedSizeStock: Record<string, string> = usesSizeStock
    ? Object.fromEntries(
        sizeLabels.map((label) => [label, sizeStockInputs[label] ?? "0"])
      )
    : distributeStock(parseStockInput(stock) ?? 0, sizeLabels);
  const sizeStockTotal = Object.values(displayedSizeStock).reduce(
    (sum, value) => sum + (parseStockInput(value) ?? 0),
    0
  );

  const validateSizeStock = (): Record<string, string> => {
    if (!usesSizeStock) return {};
    return Object.fromEntries(
      sizeLabels
        .filter((label) => parseStockInput(displayedSizeStock[label]) === null)
        .map((label) => [label, "Enter a whole number of 0 or greater."])
    );
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (!name.trim()) {
      next.name = "Product name is required.";
    }
    if (!description.trim()) {
      next.description = "Description is required.";
    }
    const roundedPrice = Number(Number(price).toFixed(2));
    if (!(roundedPrice > 0)) {
      next.price = "Enter a price greater than 0.";
    } else if (roundedPrice > MAX_PRICE) {
      next.price = "Price must be 99,999,999.99 or less.";
    }
    if (!usesSizeStock && parseStockInput(stock) === null) {
      next.stock = "Enter a whole number stock quantity of 0 or greater.";
    }
    const duplicateSize = findDuplicateSize(sizeLabels);
    if (duplicateSize) {
      next.sizes = `"${duplicateSize}" is listed twice. Size labels ignore letter case.`;
    }
    if (!trimmedImageUrl) {
      next.image_url = "Image URL is required.";
    } else if (!hasValidPreviewPrefix) {
      next.image_url = "Image URL must start with '/', 'http://', or 'https://'.";
    } else if (showPreviewError && acceptedImageUrl !== trimmedImageUrl) {
      next.image_url =
        "This image did not load. Fix the URL or confirm below to save it anyway.";
    }
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validationErrors = validate();
    const nextSizeStockErrors = validateSizeStock();
    setErrors(validationErrors);
    setSizeStockErrors(nextSizeStockErrors);
    const hasSizeStockErrors = Object.keys(nextSizeStockErrors).length > 0;
    if (Object.keys(validationErrors).length > 0 || hasSizeStockErrors) {
      if (validationErrors.sizes || hasSizeStockErrors) {
        setMetadataOpen(true);
      }
      setSubmitError("Fix the highlighted fields, then save again.");
      return;
    }

    const sizeStockPayload = usesSizeStock
      ? Object.fromEntries(
          sizeLabels.map((label) => [label, Number(displayedSizeStock[label])])
        )
      : undefined;

    const cleanDept = department.trim().toLowerCase();
    const cleanSub = subcategory.trim().toLowerCase();
    let categoryPayload: {
      categoryId?: number | null;
      department?: string;
      subcategory?: string;
    } = {};

    if (!cleanDept && !cleanSub) {
      categoryPayload = { categoryId: null };
    } else if (taxonomies) {
      const matched = cleanSub
        ? taxonomies.categories.find((cat) => cat.slug === cleanSub)
        : taxonomies.categories.find(
            (cat) => cat.parentId === null && cat.slug === cleanDept
          );
      categoryPayload = matched
        ? { categoryId: matched.id }
        : {
            department: cleanDept || undefined,
            subcategory: cleanSub || undefined,
          };
    } else {
      categoryPayload = {
        department: cleanDept || undefined,
        subcategory: cleanSub || undefined,
      };
    }

    const payload = {
      name: name.trim(),
      title: name.trim(),
      description: description.trim(),
      price: Number(Number(price).toFixed(2)),
      stock: usesSizeStock ? sizeStockTotal : Number(stock),
      image_url: trimmedImageUrl,
      status,
      audience,
      ...categoryPayload,
      capsuleId: capsuleId.trim() || null,
      fabric: fabric.trim() || null,
      sizes: sizeLabels,
      ...(sizeStockPayload ? { sizeStock: sizeStockPayload } : {}),
    };

    setSubmitting(true);
    try {
      if (mode === "create") {
        await adminCreateProduct(payload);
      } else if (initialProduct) {
        await adminUpdateProduct(initialProduct.id, payload);
      }
      router.push("/admin/products");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Unable to save product. Please try again.");
      }
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {submitError && (
        <div
          role="alert"
          className="border border-error/40 bg-error/5 px-4 py-3 text-xs font-mono text-error"
        >
          {submitError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-5 border border-border bg-paper p-6">
          <div>
            <label
              htmlFor="product-name"
              className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
            >
              Product Name *
            </label>
            <input
              id="product-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              {...fieldErrorProps("product-name-error", errors.name)}
              placeholder="e.g. Heavyweight Linen Overshirt"
              className="w-full h-11 border border-border-strong bg-canvas px-3 text-sm text-ink focus:border-ink focus:bg-paper focus:outline-none"
            />
            <FieldError id="product-name-error" message={errors.name} />
          </div>

          <div>
            <label
              htmlFor="product-description"
              className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
            >
              Description *
            </label>
            <textarea
              id="product-description"
              rows={5}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              {...fieldErrorProps("product-description-error", errors.description)}
              placeholder="Describe the garment silhouette, fabric feel, and fit details."
              className="w-full border border-border-strong bg-canvas p-3 text-sm text-ink focus:border-ink focus:bg-paper focus:outline-none resize-y"
            />
            <FieldError id="product-description-error" message={errors.description} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="product-price"
                className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
              >
                Price (USD) *
              </label>
              <input
                id="product-price"
                type="number"
                step="0.01"
                min="0.01"
                max={MAX_PRICE}
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                {...fieldErrorProps("product-price-error", errors.price)}
                placeholder="48.00"
                className="w-full h-11 border border-border-strong bg-canvas px-3 text-sm font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
              />
              <FieldError id="product-price-error" message={errors.price} />
            </div>

            <div>
              <label
                htmlFor="product-stock"
                className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
              >
                Stock Quantity *
              </label>
              <input
                id="product-stock"
                type="number"
                step="1"
                min="0"
                required
                readOnly={usesSizeStock}
                value={usesSizeStock ? String(sizeStockTotal) : stock}
                onChange={(e) => setStock(e.target.value)}
                {...fieldErrorProps("product-stock-error", errors.stock)}
                placeholder="20"
                className="w-full h-11 border border-border-strong bg-canvas px-3 text-sm font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none read-only:cursor-not-allowed read-only:bg-surface"
              />
              {usesSizeStock && (
                <p className="mt-1 text-[11px] font-mono text-ink-soft">
                  Calculated from Stock Per Size below.
                </p>
              )}
              <FieldError id="product-stock-error" message={errors.stock} />
            </div>

            <div>
              <label
                htmlFor="product-status"
                className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
              >
                Status *
              </label>
              <select
                id="product-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProductStatus)}
                className="w-full h-11 border border-border-strong bg-canvas px-3 text-sm font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none cursor-pointer"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="product-image-url"
              className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
            >
              Image URL *
            </label>
            <input
              id="product-image-url"
              type="text"
              required
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              {...fieldErrorProps("product-image-url-error", errors.image_url)}
              placeholder="/collection/item.webp or https://example.com/item.jpg"
              className="w-full h-11 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
            />
            <p className="mt-1 text-[11px] font-mono text-ink-soft">
              Accepts a site-relative path starting with / or an http(s) URL.
            </p>
            <FieldError id="product-image-url-error" message={errors.image_url} />
            {showPreviewError && (
              <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-2 border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={acceptedImageUrl === trimmedImageUrl}
                  onChange={(e) =>
                    setAcceptedImageUrl(e.target.checked ? trimmedImageUrl : null)
                  }
                  className="h-4 w-4 shrink-0 accent-terracotta"
                />
                The preview could not load this image. Save this URL anyway.
              </label>
            )}
          </div>

          <details
            open={metadataOpen}
            onToggle={(e) => setMetadataOpen(e.currentTarget.open)}
            className="border-t border-border pt-4 group"
          >
            <summary className="cursor-pointer text-xs font-mono uppercase tracking-wider text-ink hover:text-terracotta transition-colors list-none flex items-center justify-between">
              <span>Optional Catalog Metadata</span>
              <span className="text-ink-soft group-open:rotate-180 transition-transform">
                ▾
              </span>
            </summary>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="product-audience"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
                >
                  Audience
                </label>
                <select
                  id="product-audience"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as Audience)}
                  className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
                >
                  <option value="unisex">Unisex</option>
                  <option value="men">Men</option>
                  <option value="women">Women</option>
                  <option value="kids">Kids</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="product-department"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
                >
                  Department
                </label>
                <select
                  id="product-department"
                  value={department}
                  onChange={(e) => {
                    const nextDept = e.target.value;
                    setDepartment(nextDept);
                    if (nextDept && subcategory && taxonomies) {
                      const subMatch = taxonomies.categories.find(
                        (cat) => cat.slug === subcategory
                      );
                      if (subMatch && subMatch.parentSlug !== nextDept) {
                        setSubcategory("");
                      }
                    }
                  }}
                  className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
                >
                  <option value="">
                    {taxonomiesLoading ? "Loading departments..." : "None"}
                  </option>
                  {departmentOptions.length > 0
                    ? departmentOptions.map((dept) => (
                        <option key={dept.id} value={dept.slug}>
                          {dept.name}
                        </option>
                      ))
                    : department
                      ? (
                        <option value={department}>{department}</option>
                        )
                      : null}
                </select>
              </div>

              <div>
                <label
                  htmlFor="product-subcategory"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
                >
                  Subcategory
                </label>
                <select
                  id="product-subcategory"
                  value={subcategory}
                  onChange={(e) => {
                    const nextSub = e.target.value;
                    setSubcategory(nextSub);
                    if (nextSub && taxonomies) {
                      const subMatch = taxonomies.categories.find(
                        (cat) => cat.slug === nextSub
                      );
                      if (subMatch?.parentSlug) {
                        setDepartment(subMatch.parentSlug);
                      }
                    }
                  }}
                  className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
                >
                  <option value="">
                    {taxonomiesLoading ? "Loading subcategories..." : "None"}
                  </option>
                  {subcategoryOptions.length > 0
                    ? subcategoryOptions.map((sub) => (
                        <option key={sub.id} value={sub.slug}>
                          {sub.name}
                          {!department && sub.parentSlug
                            ? ` (${sub.parentSlug})`
                            : ""}
                        </option>
                      ))
                    : subcategory
                      ? (
                        <option value={subcategory}>{subcategory}</option>
                        )
                      : null}
                </select>
              </div>

              <div>
                <label
                  htmlFor="product-capsule"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
                >
                  Capsule
                </label>
                <select
                  id="product-capsule"
                  value={capsuleId}
                  onChange={(e) => setCapsuleId(e.target.value)}
                  className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
                >
                  <option value="">
                    {taxonomiesLoading ? "Loading capsules..." : "None"}
                  </option>
                  {capsuleOptions.length > 0
                    ? capsuleOptions.map((cap) => (
                        <option key={cap.id} value={cap.slug}>
                          {cap.name}
                        </option>
                      ))
                    : capsuleId
                      ? (
                        <option value={capsuleId}>{capsuleId}</option>
                        )
                      : null}
                </select>
              </div>

              <div>
                <label
                  htmlFor="product-fabric"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
                >
                  Fabric
                </label>
                <input
                  id="product-fabric"
                  type="text"
                  value={fabric}
                  onChange={(e) => setFabric(e.target.value)}
                  placeholder="e.g. 280 GSM organic cotton"
                  className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="product-sizes"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-1.5"
                >
                  Sizes (comma-separated)
                </label>
                <input
                  id="product-sizes"
                  type="text"
                  value={sizesInput}
                  onChange={(e) => setSizesInput(e.target.value)}
                  {...fieldErrorProps("product-sizes-error", errors.sizes)}
                  placeholder="S, M, L, XL"
                  className="w-full h-10 border border-border-strong bg-canvas px-3 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none"
                />
                <FieldError id="product-sizes-error" message={errors.sizes} />
              </div>

              {sizeLabels.length > 0 && (
                <div className="sm:col-span-2 space-y-2 border-t border-border pt-3">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
                    Stock Per Size
                  </p>
                  <p className="text-[11px] font-mono text-ink-soft">
                    {usesSizeStock
                      ? "Total stock is the sum of these sizes."
                      : "Total stock will be split across sizes as shown. Edit a size to set it yourself."}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {sizeLabels.map((label, idx) => (
                      <div key={label}>
                        <label
                          htmlFor={`size-stock-${idx}`}
                          className="block text-[10px] font-mono text-ink-soft mb-1"
                        >
                          {label}
                        </label>
                        <input
                          id={`size-stock-${idx}`}
                          type="number"
                          min="0"
                          step="1"
                          value={displayedSizeStock[label]}
                          onChange={(e) => {
                            setSizeStockInputs({
                              ...displayedSizeStock,
                              [label]: e.target.value,
                            });
                            setSizeStockDirty(true);
                          }}
                          {...fieldErrorProps(
                            `size-stock-${idx}-error`,
                            sizeStockErrors[label]
                          )}
                          className="w-full min-h-[44px] border border-border-strong bg-canvas px-2.5 text-xs font-mono text-ink focus:border-ink focus:bg-paper focus:outline-none aria-invalid:border-error"
                        />
                        <FieldError
                          id={`size-stock-${idx}-error`}
                          message={sizeStockErrors[label]}
                        />
                      </div>
                    ))}
                  </div>
                  {usesSizeStock && (
                    <button
                      type="button"
                      onClick={() => {
                        setStock(String(sizeStockTotal));
                        setSizeStockDirty(false);
                      }}
                      className="min-h-[44px] cursor-pointer text-[11px] font-mono text-ink underline underline-offset-4 hover:text-terracotta"
                    >
                      Split total evenly and edit total stock instead
                    </button>
                  )}
                </div>
              )}
            </div>
          </details>
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <div className="border border-border bg-paper p-5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft mb-3">
              Live Image Preview
            </p>
            <div className="aspect-[4/5] w-full border border-border bg-surface flex items-center justify-center overflow-hidden">
              {!trimmedImageUrl ? (
                <p className="px-4 text-center text-xs font-mono text-ink-soft">
                  Enter an image URL to preview.
                </p>
              ) : !hasValidPreviewPrefix ? (
                <p className="px-4 text-center text-xs font-mono text-error">
                  Invalid URL prefix.
                </p>
              ) : showPreviewError ? (
                <p className="px-4 text-center text-xs font-mono text-error">
                  Could not load preview image.
                </p>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={trimmedImageUrl}
                  alt={name.trim() || "Product preview"}
                  onError={() => setPreviewFailedUrl(trimmedImageUrl)}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="mt-3 pt-3 border-t border-border flex items-center justify-between text-xs font-mono">
              <span className="text-ink-soft truncate max-w-[170px]">
                {name.trim() || "Untitled product"}
              </span>
              <span className="text-ink font-semibold">
                ${price && !Number.isNaN(Number(price)) ? Number(price).toFixed(2) : "0.00"}
              </span>
            </div>
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
        <Link
          href="/admin/products"
          className="type-label px-5 py-3 border border-border-strong bg-paper text-xs tracking-wider text-ink hover:border-ink transition-colors"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={submitting}
          className="type-label px-7 py-3 bg-ink text-paper text-xs tracking-wider hover:bg-terracotta transition-colors disabled:opacity-50 cursor-pointer"
        >
          {submitting
            ? "Saving..."
            : mode === "create"
              ? "Create Product"
              : "Save Changes"}
        </button>
      </div>
    </form>
  );
}

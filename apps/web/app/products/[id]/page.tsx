import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { serverGetProductById } from "@/lib/api";
import AddToCartButton from "@/components/AddToCartButton";
import ShareButtons from "@/components/ShareButtons";

export const dynamic = "force-dynamic";

function getSiteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const productId = Number(id);

  if (!Number.isInteger(productId) || productId <= 0) {
    return { title: "Product Not Found - Clothes™ Shop" };
  }

  const product = await serverGetProductById(productId);
  if (!product) {
    return { title: "Product Not Found - Clothes™ Shop" };
  }

  const siteOrigin = getSiteOrigin();
  const pageUrl = `${siteOrigin}/products/${product.id}`;
  const ogImage =
    product.thumbnail.startsWith("http://") ||
    product.thumbnail.startsWith("https://")
      ? product.thumbnail
      : `${siteOrigin}${product.thumbnail}`;

  return {
    title: `${product.title} - Clothes™ Shop`,
    description: product.description,
    openGraph: {
      title: `${product.title} - $${product.price.toFixed(2)} USD`,
      description: product.description,
      url: pageUrl,
      type: "website",
      images: [{ url: ogImage, alt: product.title }],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);

  if (!Number.isInteger(productId) || productId <= 0) {
    notFound();
  }

  const product = await serverGetProductById(productId);
  if (!product) {
    notFound();
  }

  const inStock = product.stock > 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 bg-backdrop text-ink">
      <nav
        aria-label="Breadcrumb"
        className="mb-8 flex flex-wrap items-center gap-2 text-xs font-mono text-ink-soft"
      >
        <Link
          href="/"
          className="hover:text-ink transition-colors underline underline-offset-4 decoration-ctrl-red"
        >
          Home
        </Link>
        <span>/</span>
        <Link
          href="/catalog"
          className="uppercase hover:text-ink transition-colors"
        >
          Catalog
        </Link>
        {product.audience && (
          <>
            <span>/</span>
            <Link
              href={`/catalog?audience=${encodeURIComponent(product.audience)}`}
              className="uppercase hover:text-ink transition-colors underline underline-offset-4 decoration-border-strong hover:decoration-ink"
            >
              {product.audience}
            </Link>
          </>
        )}
        {product.department && (
          <>
            <span>/</span>
            <Link
              href={`/catalog?${new URLSearchParams({
                ...(product.audience ? { audience: product.audience } : {}),
                dept: product.department,
              }).toString()}`}
              className="uppercase hover:text-ink transition-colors underline underline-offset-4 decoration-border-strong hover:decoration-ink"
            >
              {product.department}
            </Link>
          </>
        )}
        {product.subcategory && (
          <>
            <span>/</span>
            <Link
              href={`/catalog?${new URLSearchParams({
                ...(product.audience ? { audience: product.audience } : {}),
                ...(product.department ? { dept: product.department } : {}),
                subcategory: product.subcategory,
              }).toString()}`}
              className="uppercase hover:text-ink transition-colors underline underline-offset-4 decoration-border-strong hover:decoration-ink"
            >
              {product.subcategory}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="font-bold text-ink truncate max-w-xs">
          {product.title}
        </span>
      </nav>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7 flex justify-center">
          <div className="relative aspect-square w-full max-h-[520px] overflow-hidden border border-border bg-paper p-6 sm:p-12 shadow-sm flex items-center justify-center">
            <Image
              src={product.thumbnail}
              alt={product.title}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-contain p-6"
              priority
            />

            <div className="absolute top-4 left-4">
              <span className="border border-border-strong bg-paper px-2.5 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-ink shadow-sm">
                {product.category}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-mono text-ink-soft">
              <span>REF: CLO-{String(product.id).padStart(4, "0")}</span>
              <span
                className={`border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  inStock
                    ? "border-forest/40 bg-forest/10 text-forest"
                    : "border-ctrl-red/40 bg-ctrl-red/10 text-ctrl-red"
                }`}
              >
                {inStock ? `In Stock (${product.stock} available)` : "Out of Stock"}
              </span>
            </div>

            <h1 className="type-display mt-3 text-3xl sm:text-4xl text-ink">
              {product.title}
            </h1>

            <div className="mt-4 flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-3xl font-extrabold text-ink">
                ${product.price.toFixed(2)} USD
              </span>
              <span className="text-xs font-mono text-ink-soft">
                VAT included · Free Phnom Penh delivery $30+
              </span>
            </div>

            <div className="mt-6 border-t border-border pt-6">
              <h2 className="type-label text-xs uppercase tracking-wider text-ink-soft">
                Design &amp; Material Specifications
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {product.description}
              </p>
              {product.fabric && (
                <p className="mt-2 text-xs font-mono text-ink">
                  Fabric: {product.fabric}
                </p>
              )}
            </div>

            <div className="mt-8 border-t border-border pt-6">
              <AddToCartButton product={product} />
            </div>

            <ShareButtons
              productId={product.id}
              title={product.title}
              price={product.price}
            />
          </div>

          <div className="mt-10 border-t border-border pt-6 grid grid-cols-2 gap-4 text-xs font-mono text-ink-soft">
            <div className="border border-border bg-paper p-3 shadow-xs">
              <p className="font-bold text-ink">Insured Dispatch</p>
              <p className="mt-0.5 text-[11px]">Carbon-neutral shipping</p>
            </div>
            <div className="border border-border bg-paper p-3 shadow-xs">
              <p className="font-bold text-ink">Returns</p>
              <p className="mt-0.5 text-[11px]">30-day effortless returns</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

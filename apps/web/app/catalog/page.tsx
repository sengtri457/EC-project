import Link from "next/link";
import { serverGetProducts } from "@/lib/api";
import CatalogClient from "@/components/CatalogClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "All Products - Clothes™ Cambodia",
  description:
    "Browse our complete collection of essentials, knitwear, footwear, and accessories with nationwide Cambodia delivery.",
};

export default async function CatalogPage() {
  const allProducts = await serverGetProducts();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <nav
        aria-label="Breadcrumb"
        className="mb-4 flex items-center gap-2 text-xs font-mono text-ink-soft"
      >
        <Link
          href="/"
          className="hover:text-ink transition-colors underline underline-offset-4 decoration-ctrl-red"
        >
          Home
        </Link>
        <span>/</span>
        <span className="uppercase text-ink font-semibold">Store Catalog</span>
      </nav>

      <CatalogClient initialProducts={allProducts} />
    </div>
  );
}

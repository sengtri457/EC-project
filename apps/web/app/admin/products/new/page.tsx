import Link from "next/link";
import AdminProductForm from "@/components/admin/AdminProductForm";

export default function AdminNewProductPage() {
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
          Add New Product
        </h1>
        <p className="mt-1.5 text-xs font-mono text-ink-soft">
          Create a new catalog record visible on the storefront when status is Active.
        </p>
      </div>

      <AdminProductForm mode="create" />
    </div>
  );
}

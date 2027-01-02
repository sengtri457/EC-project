import Link from "next/link";
import AdminProductForm from "@/components/admin/AdminProductForm";

export default function AdminNewProductPage() {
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
          Add New Product
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Create a new catalog record visible on the storefront when status is Active.
        </p>
      </div>

      <AdminProductForm mode="create" />
    </div>
  );
}

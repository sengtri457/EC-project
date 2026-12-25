import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/types";
import QuickAddButton from "./QuickAddButton";

interface ProductCardProps {
  product: Product;
}

export default function ProductCard({ product }: ProductCardProps) {
  return (
    <article className="group relative flex flex-col justify-between border-r border-b border-border bg-paper transition-colors hover:bg-backdrop">
      <Link
        href={`/products/${product.id}`}
        className="relative flex h-52 sm:h-64 md:h-72 w-full items-center justify-center overflow-hidden p-4 sm:p-6 bg-backdrop/60"
      >
        <Image
          src={product.thumbnail}
          alt={product.title}
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className="object-contain p-4 sm:p-5 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105"
          priority={product.id <= 3}
        />
      </Link>

      <div className="p-3.5 sm:p-4.5 pt-2 flex flex-1 flex-col justify-between">
        <div>
          <Link
            href={`/products/${product.id}`}
            className="text-xs sm:text-sm font-medium tracking-tight text-ink hover:underline underline-offset-4 decoration-1 decoration-ink block line-clamp-1"
          >
            {product.title}
          </Link>

          <p className="mt-1 text-[11px] text-ink-soft leading-relaxed line-clamp-2">
            {product.description}
          </p>
        </div>

        <div className="mt-3 pt-2.5 border-t border-border space-y-2.5 font-mono">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-ink text-xs">
              ${product.price.toFixed(2)}
            </span>

            <Link
              href={`/products/${product.id}`}
              className="type-label text-[10px] text-ink-soft hover:text-ctrl-red transition-colors uppercase tracking-widest underline underline-offset-4"
            >
              View Details
            </Link>
          </div>

          <QuickAddButton product={product} compact className="w-full" />
        </div>
      </div>
    </article>
  );
}

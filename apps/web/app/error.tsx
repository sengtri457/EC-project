"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 py-20 text-center">
      <div
        role="alert"
        className="w-full border border-border bg-paper p-10 shadow-sm"
      >
        <span className="type-label text-xs uppercase tracking-widest text-ctrl-red">
          Unexpected Error
        </span>
        <h1 className="type-display mt-3 text-3xl text-ink sm:text-4xl">
          Something Went Wrong
        </h1>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft font-mono max-w-xs mx-auto">
          We ran into a temporary issue loading this page. Try again or return
          to the storefront.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="type-label inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center bg-ink px-6 py-3 text-xs uppercase tracking-widest text-paper transition-colors hover:bg-ink-soft cursor-pointer"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="type-label inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center border border-border-strong bg-canvas px-6 py-3 text-xs uppercase tracking-widest text-ink transition-colors hover:border-ink"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ProductLoading() {
  return (
    <div
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
      role="status"
      aria-label="Loading product details"
    >
      <div className="mb-8 h-4 w-64 animate-pulse bg-surface" />

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7 flex justify-center">
          <div className="aspect-square w-full max-h-[520px] animate-pulse border border-border bg-surface" />
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="flex items-center justify-between">
            <div className="h-4 w-28 animate-pulse bg-surface" />
            <div className="h-5 w-32 animate-pulse bg-surface" />
          </div>
          <div className="h-10 w-3/4 animate-pulse bg-surface" />
          <div className="h-8 w-40 animate-pulse bg-surface" />
          <div className="border-t border-border pt-6 space-y-2">
            <div className="h-3 w-48 animate-pulse bg-surface" />
            <div className="h-4 w-full animate-pulse bg-surface" />
            <div className="h-4 w-5/6 animate-pulse bg-surface" />
          </div>
          <div className="border-t border-border pt-6 space-y-3">
            <div className="flex gap-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-11 w-14 animate-pulse bg-surface"
                />
              ))}
            </div>
            <div className="h-12 w-full animate-pulse bg-surface" />
          </div>
        </div>
      </div>
    </div>
  );
}

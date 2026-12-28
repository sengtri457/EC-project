export default function CatalogLoading() {
  return (
    <div
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6"
      role="status"
      aria-label="Loading catalog"
    >
      <div className="h-4 w-40 animate-pulse bg-surface" />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b-2 border-ink pb-6">
        <div className="space-y-2">
          <div className="h-3 w-24 animate-pulse bg-surface" />
          <div className="h-9 w-64 animate-pulse bg-surface" />
          <div className="h-4 w-80 max-w-full animate-pulse bg-surface" />
        </div>
        <div className="h-4 w-32 animate-pulse bg-surface" />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="h-10 w-28 animate-pulse bg-surface" />
        <div className="flex gap-3">
          <div className="h-10 w-48 animate-pulse bg-surface" />
          <div className="h-10 w-36 animate-pulse bg-surface" />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 border-t border-l border-border">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="border-r border-b border-border bg-paper p-4 space-y-3"
          >
            <div className="aspect-square w-full animate-pulse bg-surface" />
            <div className="h-3 w-20 animate-pulse bg-surface" />
            <div className="h-4 w-3/4 animate-pulse bg-surface" />
            <div className="h-4 w-1/3 animate-pulse bg-surface" />
          </div>
        ))}
      </div>
    </div>
  );
}

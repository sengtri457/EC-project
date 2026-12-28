export default function Loading() {
  return (
    <div
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10"
      role="status"
      aria-label="Loading page"
    >
      <div className="h-[42vh] min-h-[280px] w-full animate-pulse border border-border bg-surface" />

      <div className="space-y-4">
        <div className="h-5 w-48 animate-pulse bg-surface" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="border border-border bg-paper p-3 space-y-3"
            >
              <div className="aspect-square w-full animate-pulse bg-surface" />
              <div className="h-3 w-20 animate-pulse bg-surface" />
              <div className="h-4 w-3/4 animate-pulse bg-surface" />
              <div className="h-3 w-1/3 animate-pulse bg-surface" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

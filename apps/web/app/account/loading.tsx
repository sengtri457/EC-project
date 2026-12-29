export default function AccountLoading() {
  return (
    <div
      className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-8"
      role="status"
      aria-label="Loading account"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-ink pb-6">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 animate-pulse rounded-full bg-surface" />
          <div className="space-y-2">
            <div className="h-3 w-28 animate-pulse bg-surface" />
            <div className="h-7 w-48 animate-pulse bg-surface" />
          </div>
        </div>
        <div className="h-11 w-28 animate-pulse bg-surface" />
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="border border-border bg-paper p-5 space-y-2"
          >
            <div className="h-3 w-24 animate-pulse bg-surface" />
            <div className="h-8 w-12 animate-pulse bg-surface" />
          </div>
        ))}
      </div>

      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="h-36 w-full animate-pulse border border-border bg-paper"
          />
        ))}
      </div>
    </div>
  );
}

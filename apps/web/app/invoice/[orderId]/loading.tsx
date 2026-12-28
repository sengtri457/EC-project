export default function InvoiceLoading() {
  return (
    <div
      className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6"
      role="status"
      aria-label="Loading invoice"
    >
      <div className="h-12 w-full animate-pulse bg-surface" />

      <div className="h-20 w-full animate-pulse border border-border bg-paper" />

      <div className="border border-border bg-paper overflow-hidden">
        <div className="border-b-2 border-ink p-6 sm:p-8 flex justify-between gap-4">
          <div className="h-12 w-56 animate-pulse bg-surface" />
          <div className="h-12 w-36 animate-pulse bg-surface" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 border-b border-border">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="p-4 border-r border-border last:border-r-0">
              <div className="h-3 w-20 animate-pulse bg-surface" />
              <div className="mt-2 h-4 w-28 animate-pulse bg-surface" />
            </div>
          ))}
        </div>
        <div className="p-6 sm:p-8 space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-10 w-full animate-pulse bg-surface" />
          ))}
        </div>
      </div>
    </div>
  );
}

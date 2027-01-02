interface AdminPaginationProps {
  label: string;
  page: number;
  pages: number;
  total: number;
  disabled: boolean;
  onPageChange: (page: number) => void;
}

const BUTTON_CLASS =
  "min-h-11 cursor-pointer rounded-xl border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 hover:border-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E0E12] disabled:cursor-not-allowed disabled:opacity-45";

export default function AdminPagination({
  label,
  page,
  pages,
  total,
  disabled,
  onPageChange,
}: AdminPaginationProps) {
  if (pages <= 1) return null;
  return (
    <nav
      aria-label={`${label} pages`}
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white px-5 py-3 shadow-xs"
    >
      <p aria-live="polite" className="text-xs font-medium text-neutral-600 tabular-nums">
        Page {page} of {pages} ({total} {label})
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className={BUTTON_CLASS}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={disabled || page >= pages}
          onClick={() => onPageChange(page + 1)}
          className={BUTTON_CLASS}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

interface AdminPaginationProps {
  label: string;
  page: number;
  pages: number;
  total: number;
  disabled: boolean;
  onPageChange: (page: number) => void;
}

const BUTTON_CLASS =
  "min-h-[44px] cursor-pointer border border-border-strong bg-paper px-4 uppercase tracking-wider text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40";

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
      className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs"
    >
      <p aria-live="polite" className="text-ink-soft">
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

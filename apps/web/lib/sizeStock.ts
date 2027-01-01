export function parseSizeLabels(input: string): string[] {
  const labels = input
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
  return Array.from(new Set(labels));
}

// "M" and "m" collide at checkout, which matches sizes case-insensitively.
export function findDuplicateSize(labels: string[]): string | null {
  const seen = new Set<string>();
  for (const label of labels) {
    const key = label.toLowerCase();
    if (seen.has(key)) return label;
    seen.add(key);
  }
  return null;
}

// Mirrors distribute_stock_across_sizes in apps/api/app/models/product.py.
export function distributeStock(
  total: number,
  labels: string[]
): Record<string, string> {
  const safeTotal = Math.max(0, total);
  const base = Math.floor(safeTotal / labels.length);
  const remainder = safeTotal % labels.length;
  return Object.fromEntries(
    labels.map((label, idx) => [label, String(base + (idx < remainder ? 1 : 0))])
  );
}

export function parseStockInput(value: string): number | null {
  const parsed = Number(value);
  return value.trim() !== "" && Number.isInteger(parsed) && parsed >= 0
    ? parsed
    : null;
}

export function getCartLineKey(
  productId: number,
  size?: string | null
): string {
  const normalized = (size || "").trim().toUpperCase();
  return `${productId}::${normalized || "ONE_SIZE"}`;
}

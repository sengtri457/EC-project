export function getCartLineKey(
  productId: number,
  size?: string | null
): string {
  const normalized = (size || "").trim();
  return `${productId}::${normalized || "ONE_SIZE"}`;
}

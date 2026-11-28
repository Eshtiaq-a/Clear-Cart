/** Default listing image when the seller skips upload/URL. */
export const DEFAULT_PRODUCT_IMAGE_URL =
  "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=80";

export const PRODUCT_IMAGES_BUCKET = "product-images";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function isAllowedProductImage(file: File): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_TYPES.has(file.type)) {
    return { ok: false, error: "Use a JPG, PNG, WEBP, or GIF image." };
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image must be under 5 MB." };
  }
  return { ok: true };
}

export function resolveProductImageUrl(imageUrl?: string | null): string {
  const trimmed = typeof imageUrl === "string" ? imageUrl.trim() : "";
  return trimmed || DEFAULT_PRODUCT_IMAGE_URL;
}

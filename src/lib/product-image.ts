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

const ALLOWED_IMAGE_HOSTS = new Set([
  "images.unsplash.com",
  "placehold.co",
]);

export function isAllowedProductImageUrl(imageUrl?: string | null): boolean {
  const trimmed = typeof imageUrl === "string" ? imageUrl.trim() : "";
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) return true;
  return parsed.hostname.endsWith(".supabase.co")
    && parsed.pathname.startsWith("/storage/v1/object/public/");
}

export function resolveProductImageUrl(imageUrl?: string | null): string {
  const trimmed = typeof imageUrl === "string" ? imageUrl.trim() : "";
  if (!trimmed) return DEFAULT_PRODUCT_IMAGE_URL;
  return isAllowedProductImageUrl(trimmed) ? trimmed : DEFAULT_PRODUCT_IMAGE_URL;
}

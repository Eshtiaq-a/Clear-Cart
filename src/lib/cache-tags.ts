import { revalidateTag } from "next/cache";

export const CACHE_TAGS = {
  catalog: "clearcart:catalog",
  platformImpact: "clearcart:platform-impact",
} as const;

export function revalidateCatalogCache(): void {
  try {
    revalidateTag(CACHE_TAGS.catalog, "max");
  } catch {
    // Safe no-op outside Next.js request/server contexts (e.g., unit tests).
  }
}

export function revalidateOrderAndCatalogCache(): void {
  try {
    revalidateTag(CACHE_TAGS.catalog, "max");
    revalidateTag(CACHE_TAGS.platformImpact, "max");
  } catch {
    // Safe no-op outside Next.js request/server contexts (e.g., unit tests).
  }
}

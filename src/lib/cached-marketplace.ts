import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { getPlatformImpactSummary, type PlatformImpactResult } from "@/lib/platform-impact";
import { getPublicCatalog, type PublicCatalogResult } from "@/lib/public-catalog";

export async function getCachedPublicCatalog(options?: {
  category?: string | null;
  limit?: number;
}): Promise<PublicCatalogResult> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.catalog);
  return getPublicCatalog(options);
}

export async function getCachedPlatformImpact(): Promise<PlatformImpactResult> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.platformImpact);
  return getPlatformImpactSummary();
}

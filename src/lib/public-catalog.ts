import { createClient } from "@supabase/supabase-js";
import type { Product } from "@/data/products";
import { getDemoCatalog, getDemoProductsByCategory } from "@/lib/demo-catalog";
import { mapProductRow, type ProductRow } from "@/lib/map-product";
import { isPublicCatalogProduct } from "@/lib/public-catalog-guards";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export type PublicCatalogResult = {
  products: Product[];
  source: "supabase" | "demo-seed";
  error?: string;
};

export { isPublicCatalogProduct } from "@/lib/public-catalog-guards";

const CATALOG_TIMEOUT_MS = 8_000;

function utcTodayKey(now = new Date()): string {
  return [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function demoCatalog(category?: string | null): PublicCatalogResult {
  const products = (category
    ? getDemoProductsByCategory(category)
    : getDemoCatalog()
  ).filter((product) => isPublicCatalogProduct(product));
  return { products, source: "demo-seed" };
}

async function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Catalog request timed out")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Shared public catalog loader used by `/api/products` and the homepage.
 * Falls back to the demo seed when Supabase is empty, misconfigured, or slow.
 */
export async function getPublicCatalog(options?: {
  category?: string | null;
  limit?: number;
}): Promise<PublicCatalogResult> {
  const category = options?.category?.trim() || null;
  const limit = Math.min(50, Math.max(1, options?.limit ?? 50));

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);

    let query = supabase
      .from("products")
      .select(
        "id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at, deleted_at",
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (category) query = query.eq("category", category);

    let rows: ProductRow[] | null = null;
    try {
      const primary = await withTimeout(query, CATALOG_TIMEOUT_MS);
      if (primary.error) throw primary.error;
      rows = (primary.data ?? []) as ProductRow[];
    } catch (primaryError) {
      // Older schemas may lack deleted_at, or the first query timed out.
      let fallbackQuery = supabase
        .from("products")
        .select(
          "id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (category) fallbackQuery = fallbackQuery.eq("category", category);

      try {
        const fallback = await withTimeout(fallbackQuery, CATALOG_TIMEOUT_MS);
        if (fallback.error) {
          console.error(
            "Supabase products list error — falling back to demo catalog:",
            primaryError,
          );
          return {
            ...demoCatalog(category),
            error: "Live catalog unavailable; showing fallback inventory.",
          };
        }
        rows = (fallback.data ?? []) as ProductRow[];
      } catch (fallbackError) {
        console.error(
          "Supabase products list timed out — falling back to demo catalog:",
          fallbackError,
        );
        return {
          ...demoCatalog(category),
          error: "Live catalog timed out; showing fallback inventory.",
        };
      }
    }

    const todayKey = utcTodayKey();
    const products = (rows ?? [])
      .filter((row) => {
        if (!row.name?.trim()) return false;
        const expiry = typeof row.expiry_date === "string" ? row.expiry_date : null;
        return !expiry || expiry >= todayKey;
      })
      .map((row) => mapProductRow(row))
      .filter((product) => isPublicCatalogProduct(product));

    if (products.length === 0) {
      return demoCatalog(category);
    }

    return { products, source: "supabase" };
  } catch (error) {
    console.error("Unexpected products list error — falling back to demo catalog:", error);
    return {
      ...demoCatalog(category),
      error: "Unable to reach the live catalog; showing fallback inventory.",
    };
  }
}

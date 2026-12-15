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

function demoCatalogAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.CLEAR_CART_DISABLE_DEMO !== "1";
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

function logCatalogError(label: string, error: unknown) {
  const details = error && typeof error === "object"
    ? error as { message?: string; code?: string; details?: string; hint?: string }
    : null;
  console.error(
    label,
    details?.message || error,
    details?.code || "",
    details?.details || "",
    details?.hint || "",
  );
}

/**
 * Shared public catalog loader used by `/api/products` and the homepage.
 *
 * The sellability filter is applied in TypeScript (`isPublicCatalogProduct`).
 * It does not read migration 014 columns. The SQL policy added in 014
 * (`seller_is_active`) only affects which rows PostgREST returns after that
 * migration is applied. Before 014, a missing column or a failed rich select
 * falls through to a smaller column list instead of looking like an empty shop.
 *
 * Demo products are not shown in production. Apply migrations 014 then 015
 * before relying on the new checkout and event functions.
 */
export async function getPublicCatalog(options?: {
  category?: string | null;
  limit?: number;
}): Promise<PublicCatalogResult> {
  const category = options?.category?.trim() || null;
  const limit = Math.min(201, Math.max(1, options?.limit ?? 100));

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);

    let query = supabase
      .from("products")
      .select(
        "id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at, deleted_at",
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
      logCatalogError("Supabase products list error:", primaryError);
      // Older schemas may lack deleted_at or transparency columns.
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
          logCatalogError("Supabase products legacy list error:", fallback.error);
          let minimalQuery = supabase
            .from("products")
            .select("id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, created_at")
            .order("created_at", { ascending: false })
            .limit(limit);
          if (category) minimalQuery = minimalQuery.eq("category", category);
          const minimal = await withTimeout(minimalQuery, CATALOG_TIMEOUT_MS).catch((minimalError: unknown) => {
            logCatalogError("Supabase products minimal list error:", minimalError);
            return { data: null, error: minimalError };
          });
          if (!minimal.error && minimal.data) {
            rows = minimal.data as ProductRow[];
          } else if (!demoCatalogAllowed()) {
            return { products: [], source: "supabase", error: "Live catalog unavailable." };
          } else {
            return {
              ...demoCatalog(category),
              error: "Live catalog unavailable; showing fallback inventory.",
            };
          }
        } else {
          rows = (fallback.data ?? []) as ProductRow[];
        }
      } catch (fallbackError) {
        console.error(
          "Supabase products list timed out — falling back to demo catalog:",
          fallbackError,
        );
        if (!demoCatalogAllowed()) {
          return { products: [], source: "supabase", error: "Live catalog timed out." };
        }
        return {
          ...demoCatalog(category),
          error: "Live catalog timed out; showing fallback inventory.",
        };
      }
    }

    const products = (rows ?? [])
      .filter((row) => Boolean(row.name?.trim()))
      .map((row) => mapProductRow(row))
      .filter((product) => isPublicCatalogProduct(product));

    if (products.length === 0 && demoCatalogAllowed()) {
      return demoCatalog(category);
    }

    return { products, source: "supabase" };
  } catch (error) {
    console.error("Unexpected products list error — falling back to demo catalog:", error);
    if (!demoCatalogAllowed()) {
      return { products: [], source: "supabase", error: "Unable to reach the live catalog." };
    }
    return {
      ...demoCatalog(category),
      error: "Unable to reach the live catalog; showing fallback inventory.",
    };
  }
}

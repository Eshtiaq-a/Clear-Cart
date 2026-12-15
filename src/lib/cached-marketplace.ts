import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import type { Product } from "@/data/products";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { getDemoProductById } from "@/lib/demo-catalog";
import { mapProductRow, type ProductRow } from "@/lib/map-product";
import { getPlatformImpactSummary, type PlatformImpactResult } from "@/lib/platform-impact";
import { isProductUuid } from "@/lib/product-id";
import { getPublicCatalog, isPublicCatalogProduct, type PublicCatalogResult } from "@/lib/public-catalog";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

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

export async function getCachedProductById(id: string): Promise<{
  product: Product | null;
  source: "supabase" | "demo-seed";
}> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.catalog);

  if (!isProductUuid(id)) {
    if (process.env.NODE_ENV !== "production") {
      const demo = getDemoProductById(id);
      if (demo) return { product: demo, source: "demo-seed" };
    }
    return { product: null, source: "supabase" };
  }

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at",
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      const legacy = await supabase
        .from("products")
        .select(
          "id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at",
        )
        .eq("id", id)
        .maybeSingle();
      if (!legacy.error && legacy.data) {
        return { product: mapProductRow(legacy.data), source: "supabase" };
      }
      if (process.env.NODE_ENV !== "production") {
        const demo = getDemoProductById(id);
        if (demo) return { product: demo, source: "demo-seed" };
      }
      return { product: null, source: "supabase" };
    }

    if (!data) {
      if (process.env.NODE_ENV !== "production") {
        const demo = getDemoProductById(id);
        if (demo) return { product: demo, source: "demo-seed" };
      }
      return { product: null, source: "supabase" };
    }

    const product = mapProductRow(data);
    if (data.seller_id) {
      const seller = await supabase
        .from("public_sellers")
        .select("display_name")
        .eq("id", data.seller_id)
        .maybeSingle();
      if (!seller.error && seller.data?.display_name) {
        product.seller = { name: seller.data.display_name, verified: false };
      }
    }
    return { product, source: "supabase" };
  } catch {
    if (process.env.NODE_ENV !== "production") {
      const demo = getDemoProductById(id);
      if (demo) return { product: demo, source: "demo-seed" };
    }
    return { product: null, source: "supabase" };
  }
}

export async function getCachedSimilarProducts(id: string): Promise<Product[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.catalog);

  if (!isProductUuid(id)) {
    return [];
  }

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);

    const { data: rpcData, error: rpcError } = await supabase.rpc("find_similar_products", {
      p_product_id: id,
      p_limit: 4,
    });

    if (!rpcError) {
      return ((rpcData ?? []) as ProductRow[])
        .map((row) => mapProductRow(row))
        .filter((product) => isPublicCatalogProduct(product));
    }

    const { data: current } = await supabase
      .from("products")
      .select("id, category")
      .eq("id", id)
      .maybeSingle();

    if (!current?.category) return [];

    const { data: rows } = await supabase
      .from("products")
      .select(
        "id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at",
      )
      .eq("category", current.category)
      .neq("id", id)
      .is("deleted_at", null)
      .limit(8);

    return ((rows ?? []) as ProductRow[])
      .map((row) => mapProductRow(row))
      .filter((product) => isPublicCatalogProduct(product))
      .slice(0, 4);
  } catch {
    return [];
  }
}

import { createClient } from "@supabase/supabase-js";
import type { Product } from "@/data/products";
import { loadBuyerOrdersForImpact } from "@/lib/buyer-orders";
import { isCompletedOrderStatus } from "@/lib/impact";
import { mapProductRow, type ProductRow } from "@/lib/map-product";
import { isPublicCatalogProduct, getPublicCatalog } from "@/lib/public-catalog";
import { buyAgainProducts, rankForYou, recentlyViewedProducts } from "@/lib/retention-recommendations";
import { isMissingSchema } from "@/lib/schema-availability";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const PRODUCT_COLUMNS = "id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at";

export type RetentionHomePayload = {
  signedIn: boolean;
  forYou: Product[];
  recentlyViewed: Product[];
  buyAgain: Product[];
  following: Product[];
  followingAvailable: boolean;
};

export const emptyRetentionHome = (signedIn = false): RetentionHomePayload => ({
  signedIn,
  forYou: [],
  recentlyViewed: [],
  buyAgain: [],
  following: [],
  followingAvailable: false,
});

function sellable(products: Product[]): Product[] {
  return products.filter((product) => isPublicCatalogProduct(product) && product.status !== "sold-out" && product.remainingStock > 0);
}

async function rowsForSellers(sellerIds: string[]): Promise<Product[]> {
  if (sellerIds.length === 0) return [];
  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .in("seller_id", sellerIds)
      .order("created_at", { ascending: false })
      .limit(24);
    if (error || !data) return [];
    return sellable((data as ProductRow[]).map((row) => mapProductRow(row)));
  } catch (error) {
    console.warn("Followed seller listings skipped:", error);
    return [];
  }
}

export async function loadRetentionHome(supabase: ServerClient): Promise<RetentionHomePayload> {
  const catalog = await getPublicCatalog({ limit: 100 });
  const products = sellable(catalog.products);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return emptyRetentionHome(false);

  const views = await supabase
    .from("product_events")
    .select("product_id, created_at")
    .eq("user_id", user.id)
    .eq("event_type", "view")
    .order("created_at", { ascending: false })
    .limit(40);

  const viewIds = !views.error
    ? (views.data || []).map((row) => String(row.product_id || "")).filter(Boolean)
    : [];
  if (views.error && !isMissingSchema(views.error) && views.error.code !== "42501") {
    console.warn("Recent views skipped:", views.error.message);
  }

  let viewedCategories: string[] = [];
  if (viewIds.length > 0) {
    const { data, error } = await supabase
      .from("products")
      .select("id, category")
      .in("id", [...new Set(viewIds)]);
    if (!error && data) {
      const categoryById = new Map(data.map((row) => [row.id, row.category || ""]));
      viewedCategories = viewIds.map((id) => categoryById.get(id) || "").filter(Boolean);
    }
  }

  const ordersResult = await loadBuyerOrdersForImpact(supabase, user.id);
  const purchasedIds: string[] = [];
  const purchasedCategories: string[] = [];
  if (!ordersResult.error) {
    for (const order of ordersResult.orders) {
      if (!isCompletedOrderStatus(order.status)) continue;
      for (const item of order.order_items || []) {
        const product = Array.isArray(item.products) ? item.products[0] : item.products;
        if (item.product_id) purchasedIds.push(item.product_id);
        if (product?.category) purchasedCategories.push(product.category);
      }
    }
  }

  const follows = await supabase
    .from("seller_follows")
    .select("seller_id, created_at")
    .eq("follower_id", user.id)
    .order("created_at", { ascending: false });

  const followingAvailable = !follows.error;
  const sellerIds = !follows.error
    ? (follows.data || []).map((row) => String(row.seller_id || "")).filter(Boolean)
    : [];
  if (follows.error && !isMissingSchema(follows.error)) {
    console.warn("Seller follows skipped:", follows.error.message);
  }

  const buyAgain = buyAgainProducts(purchasedIds, products);
  return {
    signedIn: true,
    forYou: rankForYou(products, {
      viewedCategories,
      purchasedCategories,
      excludeIds: buyAgain.map((product) => product.id),
    }),
    recentlyViewed: recentlyViewedProducts(viewIds, products),
    buyAgain,
    following: await rowsForSellers(sellerIds),
    followingAvailable,
  };
}

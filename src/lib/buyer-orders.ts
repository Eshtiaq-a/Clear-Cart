import type { SupabaseClient } from "@supabase/supabase-js";
import { isOrderRlsRecursionError } from "@/lib/order-rls";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export { isOrderRlsRecursionError } from "@/lib/order-rls";

export type BuyerOrderProduct = {
  name?: string | null;
  image_url?: string | null;
  category?: string | null;
  original_price?: number | null;
  stock_unit?: string | null;
} | null;

export type BuyerOrderItem = {
  id: string;
  product_id?: string | null;
  quantity: number;
  price: number;
  original_price?: number | null;
  products?: BuyerOrderProduct | BuyerOrderProduct[] | null;
};

export type BuyerOrder = {
  id: string;
  total: number | string;
  status: string;
  created_at: string;
  delivery_name?: string | null;
  delivery_address?: string | null;
  order_items?: BuyerOrderItem[] | null;
};

const LIST_SELECT = `
  id,
  total,
  status,
  created_at,
  order_items (
    id,
    quantity,
    price,
    products (
      name,
      image_url
    )
  )
`;

/** Richer select for personal impact aggregation (includes price snapshots). */
const IMPACT_LIST_SELECT = `
  id,
  total,
  status,
  created_at,
  order_items (
    id,
    product_id,
    quantity,
    price,
    original_price,
    products (
      name,
      image_url,
      category,
      original_price,
      stock_unit
    )
  )
`;

const IMPACT_LIST_SELECT_FALLBACK = `
  id,
  total,
  status,
  created_at,
  order_items (
    id,
    product_id,
    quantity,
    price,
    products (
      name,
      image_url,
      category,
      original_price,
      stock_unit
    )
  )
`;

const DETAIL_SELECT = `
  id,
  total,
  status,
  created_at,
  delivery_name,
  delivery_address,
  order_items (
    id,
    product_id,
    quantity,
    price,
    original_price,
    products (
      name,
      image_url,
      category,
      original_price,
      stock_unit
    )
  )
`;

const DETAIL_SELECT_FALLBACK = `
  id,
  total,
  status,
  created_at,
  order_items (
    id,
    product_id,
    quantity,
    price,
    products (
      name,
      image_url,
      category,
      original_price
    )
  )
`;

async function listOrders(client: SupabaseClient, userId: string, select: string) {
  return client
    .from("orders")
    .select(select)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
}

async function getOrder(client: SupabaseClient, userId: string, orderId: string, select: string) {
  return client
    .from("orders")
    .select(select)
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
}

/**
 * Load the authenticated buyer's orders.
 * Prefers the session client (RLS). If owner/seller policies recurse (42P17),
 * falls back to the service-role client while still filtering by userId.
 */
async function loadBuyerOrderList(
  sessionClient: SupabaseClient,
  userId: string,
  select: string,
  fallbackSelect?: string,
): Promise<{ orders: BuyerOrder[]; error: string | null }> {
  const primary = await listOrders(sessionClient, userId, select);
  if (!primary.error) {
    return { orders: (primary.data as unknown as BuyerOrder[]) ?? [], error: null };
  }

  if (!isOrderRlsRecursionError(primary.error) && fallbackSelect) {
    console.error("Buyer orders query error:", primary.error);
    const columnFallback = await listOrders(sessionClient, userId, fallbackSelect);
    if (!columnFallback.error) {
      return { orders: (columnFallback.data as unknown as BuyerOrder[]) ?? [], error: null };
    }
    if (!isOrderRlsRecursionError(columnFallback.error)) {
      return { orders: [], error: columnFallback.error.message || "Unable to load orders" };
    }
  } else if (!isOrderRlsRecursionError(primary.error)) {
    console.error("Buyer orders query error:", primary.error);
    return { orders: [], error: primary.error.message || "Unable to load orders" };
  }

  try {
    const service = createSupabaseServiceClient();
    let privileged = await listOrders(service, userId, select);
    if (privileged.error && fallbackSelect && !isOrderRlsRecursionError(privileged.error)) {
      privileged = await listOrders(service, userId, fallbackSelect);
    }
    if (privileged.error) {
      console.error("Buyer orders service-role fallback failed:", privileged.error);
      return { orders: [], error: "Unable to load orders" };
    }
    return { orders: (privileged.data as unknown as BuyerOrder[]) ?? [], error: null };
  } catch (error) {
    console.error("Buyer orders service-role unavailable:", error);
    return { orders: [], error: "Unable to load orders" };
  }
}

export async function loadBuyerOrders(
  sessionClient: SupabaseClient,
  userId: string,
): Promise<{ orders: BuyerOrder[]; error: string | null }> {
  return loadBuyerOrderList(sessionClient, userId, LIST_SELECT);
}

/** Orders with original_price / category / stock_unit for personal impact aggregation. */
export async function loadBuyerOrdersForImpact(
  sessionClient: SupabaseClient,
  userId: string,
): Promise<{ orders: BuyerOrder[]; error: string | null }> {
  return loadBuyerOrderList(
    sessionClient,
    userId,
    IMPACT_LIST_SELECT,
    IMPACT_LIST_SELECT_FALLBACK,
  );
}

export async function loadBuyerOrderById(
  sessionClient: SupabaseClient,
  userId: string,
  orderId: string,
): Promise<{ order: BuyerOrder | null; error: string | null; notFound: boolean }> {
  const primary = await getOrder(sessionClient, userId, orderId, DETAIL_SELECT);
  if (!primary.error) {
    return {
      order: (primary.data as unknown as BuyerOrder | null) ?? null,
      error: null,
      notFound: !primary.data,
    };
  }

  if (!isOrderRlsRecursionError(primary.error)) {
    console.error("Buyer order detail query error:", primary.error);
    const fallback = await getOrder(sessionClient, userId, orderId, DETAIL_SELECT_FALLBACK);
    if (!fallback.error) {
      return {
        order: (fallback.data as unknown as BuyerOrder | null) ?? null,
        error: null,
        notFound: !fallback.data,
      };
    }
    if (!isOrderRlsRecursionError(fallback.error)) {
      return {
        order: null,
        error: fallback.error.message || "Unable to load order",
        notFound: false,
      };
    }
  }

  try {
    const service = createSupabaseServiceClient();
    let privileged = await getOrder(service, userId, orderId, DETAIL_SELECT);
    if (privileged.error && !isOrderRlsRecursionError(privileged.error)) {
      privileged = await getOrder(service, userId, orderId, DETAIL_SELECT_FALLBACK);
    }
    if (privileged.error) {
      console.error("Buyer order detail service-role fallback failed:", privileged.error);
      return { order: null, error: "Unable to load order", notFound: false };
    }
    return {
      order: (privileged.data as unknown as BuyerOrder | null) ?? null,
      error: null,
      notFound: !privileged.data,
    };
  } catch (error) {
    console.error("Buyer order detail service-role unavailable:", error);
    return { order: null, error: "Unable to load order", notFound: false };
  }
}

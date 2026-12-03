import {
  computePlatformImpactFromOrders,
  type ImpactSummary,
  type PlatformImpactOrder,
} from "@/lib/impact";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export type PlatformImpactResult = {
  summary: ImpactSummary;
  /** Where the totals came from. */
  source: "orders" | "unavailable";
  /** True when the query succeeded and at least one completed order exists. */
  hasCompletedOrders: boolean;
  error?: string;
};

const EMPTY_SUMMARY: ImpactSummary = {
  itemsRescued: 0,
  moneySaved: 0,
  wasteKg: 0,
  co2eKg: 0,
  orderCount: 0,
};

function emptyResult(partial?: Partial<PlatformImpactResult>): PlatformImpactResult {
  return {
    summary: EMPTY_SUMMARY,
    source: "unavailable",
    hasCompletedOrders: false,
    ...partial,
  };
}

/**
 * Read-only platform impact for the public homepage.
 * Uses the server service-role client when configured so RLS owner policies
 * do not hide aggregate marketplace totals. Never returns PII.
 */
export async function getPlatformImpactSummary(): Promise<PlatformImpactResult> {
  let client;
  try {
    client = createSupabaseServiceClient();
  } catch (error) {
    console.error(
      "Platform impact unavailable: service role is not configured on the server.",
      error instanceof Error ? error.message : error,
    );
    return emptyResult({
      error: "Platform impact is temporarily unavailable.",
    });
  }

  try {
    const primary = await client
      .from("orders")
      .select(`
        id,
        status,
        order_items (
          quantity,
          price,
          original_price,
          products (
            category,
            stock_unit,
            original_price
          )
        )
      `)
      .in("status", ["confirmed", "delivered"]);

    let rows: PlatformImpactOrder[] | null = null;

    if (primary.error) {
      // Older DBs may lack original_price / stock_unit columns.
      console.error("Platform impact primary query error:", primary.error.message);
      const fallback = await client
        .from("orders")
        .select(`
          id,
          status,
          order_items (
            quantity,
            price,
            products (
              category,
              original_price
            )
          )
        `)
        .in("status", ["confirmed", "delivered"]);

      if (fallback.error) {
        console.error("Platform impact fallback query error:", fallback.error.message);
        return emptyResult({
          error: "Unable to load platform impact right now.",
        });
      }
      rows = (fallback.data ?? []) as PlatformImpactOrder[];
    } else {
      rows = (primary.data ?? []) as PlatformImpactOrder[];
    }

    const summary = computePlatformImpactFromOrders(rows ?? []);
    return {
      summary,
      source: "orders",
      hasCompletedOrders: summary.orderCount > 0,
    };
  } catch (error) {
    console.error("Unexpected platform impact error:", error);
    return emptyResult({
      error: "Unable to load platform impact right now.",
    });
  }
}

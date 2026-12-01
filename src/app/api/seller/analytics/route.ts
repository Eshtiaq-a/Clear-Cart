import { NextRequest, NextResponse } from "next/server";
import {
  buildSellerAnalytics,
  emptySellerAnalytics,
  normalizeAnalyticsRange,
  type SellerAnalyticsResult,
  type SellerSaleLine,
} from "@/lib/seller-analytics";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type RpcPayload = Omit<SellerAnalyticsResult, "source" | "hint">;

function asNumber(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function normalizeRpcPayload(payload: RpcPayload, rangeDays: 7 | 30 | 90): SellerAnalyticsResult {
  return {
    range_days: rangeDays,
    totals: {
      revenue: asNumber(payload?.totals?.revenue),
      units: asNumber(payload?.totals?.units),
      orders: asNumber(payload?.totals?.orders),
      avg_order_value: asNumber(payload?.totals?.avg_order_value),
    },
    series: Array.isArray(payload?.series)
      ? payload.series.map((point) => ({
        date: String(point.date),
        revenue: asNumber(point.revenue),
        units: asNumber(point.units),
        orders: asNumber(point.orders),
      }))
      : [],
    top_products: Array.isArray(payload?.top_products)
      ? payload.top_products.map((item) => ({
        product_id: String(item.product_id),
        name: String(item.name || "Product"),
        revenue: asNumber(item.revenue),
        units: asNumber(item.units),
      }))
      : [],
    by_category: Array.isArray(payload?.by_category)
      ? payload.by_category.map((item) => ({
        category: String(item.category || "Uncategorized"),
        revenue: asNumber(item.revenue),
        units: asNumber(item.units),
      }))
      : [],
    source: "rpc",
  };
}

export async function GET(request: NextRequest) {
  try {
    const rangeDays = normalizeAnalyticsRange(request.nextUrl.searchParams.get("days"));
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("is_seller")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.is_seller !== true) {
      return NextResponse.json({ error: "Seller access required" }, { status: 403 });
    }

    const rpc = await supabase.rpc("get_seller_sales_analytics", { p_days: rangeDays });
    if (!rpc.error && rpc.data) {
      return NextResponse.json(normalizeRpcPayload(rpc.data as RpcPayload, rangeDays));
    }

    // Fallback when the analytics migration/RPC is not applied yet.
    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id, name, category")
      .eq("seller_id", user.id);

    if (productsError) {
      console.error("Seller analytics products error:", productsError);
      return NextResponse.json(
        emptySellerAnalytics(rangeDays, "Unable to load seller products for analytics."),
      );
    }

    const productIds = (products ?? []).map((product) => product.id);
    if (productIds.length === 0) {
      return NextResponse.json(
        emptySellerAnalytics(rangeDays, "List a product and complete a sale to see analytics."),
      );
    }

    const productMeta = new Map(
      (products ?? []).map((product) => [
        product.id,
        {
          name: product.name || "Product",
          category: product.category || "Uncategorized",
        },
      ]),
    );

    const { data: lines, error: linesError } = await supabase
      .from("order_items")
      .select(`
        id,
        order_id,
        product_id,
        quantity,
        price,
        orders (
          created_at,
          status
        )
      `)
      .in("product_id", productIds);

    if (linesError) {
      console.error("Seller analytics order_items error:", linesError);
      return NextResponse.json(
        emptySellerAnalytics(
          rangeDays,
          "Run migrations/006_seller_analytics.sql in Supabase so sellers can read their sales.",
        ),
      );
    }

    const saleLines: SellerSaleLine[] = (lines ?? []).flatMap((row) => {
      const order = Array.isArray(row.orders) ? row.orders[0] : row.orders;
      const soldAt = order && typeof order === "object" && "created_at" in order
        ? String((order as { created_at?: string }).created_at || "")
        : "";
      if (!soldAt || !row.product_id || !row.order_id) return [];
      const meta = productMeta.get(row.product_id);
      return [{
        orderId: row.order_id,
        productId: row.product_id,
        productName: meta?.name || "Product",
        category: meta?.category || "Uncategorized",
        quantity: Number(row.quantity || 0),
        unitPrice: Number(row.price || 0),
        soldAt,
      }];
    });

    const analytics = buildSellerAnalytics(saleLines, rangeDays);
    if (analytics.totals.orders === 0) {
      analytics.hint = "No sales in this range yet — analytics will fill as orders come in.";
      analytics.source = "empty";
    }
    return NextResponse.json(analytics);
  } catch (error) {
    console.error("Unexpected seller analytics error:", error);
    return NextResponse.json(
      emptySellerAnalytics(30, "Unable to load seller analytics right now."),
      { status: 500 },
    );
  }
}

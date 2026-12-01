import { NextRequest, NextResponse } from "next/server";
import {
  emptyProductAnalytics,
  normalizeAnalyticsRange,
  type ProductAnalyticsResult,
} from "@/lib/product-analytics";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function asNumber(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id: productId } = await context.params;
    const rangeDays = normalizeAnalyticsRange(request.nextUrl.searchParams.get("days"));
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, name, category, image_url, seller_id")
      .eq("id", productId)
      .maybeSingle();

    if (productError) {
      console.error("Product analytics lookup error:", productError);
      return NextResponse.json({ error: "Unable to load product analytics" }, { status: 500 });
    }
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    if (product.seller_id !== user.id) {
      return NextResponse.json({ error: "Seller access required" }, { status: 403 });
    }

    const productMeta = {
      id: product.id,
      name: product.name || "Product",
      category: product.category || "",
      image_url: product.image_url || "",
    };

    const rpc = await supabase.rpc("get_product_seller_analytics", {
      p_product_id: productId,
      p_days: rangeDays,
    });

    if (!rpc.error && rpc.data) {
      const payload = rpc.data as Record<string, unknown>;
      const result: ProductAnalyticsResult = {
        product: productMeta,
        range_days: rangeDays,
        visits: asNumber(payload.visits),
        unique_visitors: asNumber(payload.unique_visitors),
        cart_adds: asNumber(payload.cart_adds),
        unique_cart_adds: asNumber(payload.unique_cart_adds),
        units_sold: asNumber(payload.units_sold),
        revenue: asNumber(payload.revenue),
        orders: asNumber(payload.orders),
        source: "rpc",
      };
      return NextResponse.json(result);
    }

    // Fallback path when migration/RPC is missing: sales from order_items only.
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - (rangeDays - 1));

    const { data: lines, error: linesError } = await supabase
      .from("order_items")
      .select(`
        quantity,
        price,
        order_id,
        orders ( created_at )
      `)
      .eq("product_id", productId);

    let unitsSold = 0;
    let revenue = 0;
    const orderIds = new Set<string>();

    if (!linesError && lines) {
      for (const row of lines) {
        const order = Array.isArray(row.orders) ? row.orders[0] : row.orders;
        const createdAt = order && typeof order === "object" && "created_at" in order
          ? String((order as { created_at?: string }).created_at || "")
          : "";
        if (!createdAt || new Date(createdAt) < since) continue;
        const qty = Number(row.quantity || 0);
        unitsSold += qty;
        revenue += qty * Number(row.price || 0);
        if (row.order_id) orderIds.add(row.order_id);
      }
    }

    let visits = 0;
    let uniqueVisitors = 0;
    let cartAdds = 0;
    let uniqueCartAdds = 0;
    let hint: string | undefined;

    const events = await supabase
      .from("product_events")
      .select("event_type, visitor_key, created_at")
      .eq("product_id", productId)
      .gte("created_at", since.toISOString());

    if (events.error) {
      hint = "Run migrations/007_product_events.sql in Supabase to track visits and cart adds.";
    } else {
      const visitKeys = new Set<string>();
      const cartKeys = new Set<string>();
      for (const event of events.data ?? []) {
        if (event.event_type === "view") {
          visits += 1;
          if (event.visitor_key) visitKeys.add(event.visitor_key);
        }
        if (event.event_type === "cart_add") {
          cartAdds += 1;
          if (event.visitor_key) cartKeys.add(event.visitor_key);
        }
      }
      uniqueVisitors = visitKeys.size;
      uniqueCartAdds = cartKeys.size;
    }

    return NextResponse.json({
      product: productMeta,
      range_days: rangeDays,
      visits,
      unique_visitors: uniqueVisitors,
      cart_adds: cartAdds,
      unique_cart_adds: uniqueCartAdds,
      units_sold: unitsSold,
      revenue,
      orders: orderIds.size,
      source: events.error ? "empty" : "query",
      hint,
    } satisfies ProductAnalyticsResult);
  } catch (error) {
    console.error("Unexpected product analytics error:", error);
    return NextResponse.json(
      emptyProductAnalytics(
        { id: "", name: "Product", category: "", image_url: "" },
        30,
        "Unable to load product analytics right now.",
      ),
      { status: 500 },
    );
  }
}

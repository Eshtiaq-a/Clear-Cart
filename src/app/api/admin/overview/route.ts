import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient, syncMissingProfiles } from "@/lib/admin-data";
import { enumerateUtcDays, resolveAdminDateRange } from "@/lib/admin-range";
import { requireAdmin } from "@/lib/authz";

export async function GET(request: NextRequest) {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const range = resolveAdminDateRange({
      range: request.nextUrl.searchParams.get("range"),
      from: request.nextUrl.searchParams.get("from"),
      to: request.nextUrl.searchParams.get("to"),
    });

    const { client, source } = getAdminDataClient(authz.supabase);
    if (source === "service_role") {
      await syncMissingProfiles(client);
    }

    const fromIso = range.from.toISOString();
    const toIso = range.to.toISOString();

    const [
      users,
      sellers,
      pendingApps,
      products,
      activeProducts,
      outOfStock,
      lowStock,
      ordersInRange,
      allOrdersCount,
      recentApps,
      recentAudit,
      newCustomers,
    ] = await Promise.all([
      client.from("profiles").select("id", { count: "exact", head: true }),
      client.from("profiles").select("id", { count: "exact", head: true }).eq("is_seller", true),
      client.from("seller_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
      client.from("products").select("id", { count: "exact", head: true }).is("deleted_at", null),
      client.from("products").select("id", { count: "exact", head: true }).is("deleted_at", null).gt("stock", 0),
      client.from("products").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("stock", 0),
      client.from("products").select("id", { count: "exact", head: true }).is("deleted_at", null).gt("stock", 0).lte("stock", 5),
      client
        .from("orders")
        .select("id, user_id, total, status, created_at, order_items(id, quantity, price, product_id, products(id, name, seller_id))")
        .gte("created_at", fromIso)
        .lte("created_at", toIso)
        .order("created_at", { ascending: false }),
      client.from("orders").select("id", { count: "exact", head: true }),
      client
        .from("seller_applications")
        .select("id, full_name, shop_name, email, status, created_at")
        .order("created_at", { ascending: false })
        .limit(8),
      client
        .from("admin_audit_logs")
        .select("id, action, target_type, target_id, created_at, metadata")
        .order("created_at", { ascending: false })
        .limit(10),
      client
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gte("created_at", fromIso)
        .lte("created_at", toIso),
    ]);

    const orderRows = ordersInRange.data ?? [];
    let revenue = 0;
    let pendingOrders = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;
    const dayMap = new Map<string, { revenue: number; orders: number }>();
    for (const day of enumerateUtcDays(range.from, range.to)) {
      dayMap.set(day, { revenue: 0, orders: 0 });
    }

    const productSales = new Map<string, { product_id: string; name: string; units: number; revenue: number }>();
    const sellerSales = new Map<string, { seller_id: string; revenue: number; units: number; orders: Set<string> }>();

    for (const order of orderRows) {
      const total = Number(order.total) || 0;
      const status = String(order.status || "pending");
      const countsAsSale = status === "confirmed" || status === "delivered";
      if (countsAsSale) revenue += total;
      if (status === "pending" || status === "confirmed") pendingOrders += 1;
      if (status === "delivered") completedOrders += 1;
      if (status === "cancelled") cancelledOrders += 1;

      const day = String(order.created_at || "").slice(0, 10);
      const bucket = dayMap.get(day);
      if (bucket && countsAsSale) {
        bucket.revenue += total;
        bucket.orders += 1;
      }

      if (!countsAsSale) continue;
      const items = Array.isArray(order.order_items) ? order.order_items : [];
      for (const item of items) {
        const product = Array.isArray(item.products) ? item.products[0] : item.products;
        const productId = String(item.product_id || product?.id || "");
        const name = String(product?.name || "Product");
        const qty = Number(item.quantity) || 0;
        const lineRevenue = qty * (Number(item.price) || 0);
        if (productId) {
          const current = productSales.get(productId) || {
            product_id: productId,
            name,
            units: 0,
            revenue: 0,
          };
          current.units += qty;
          current.revenue += lineRevenue;
          productSales.set(productId, current);
        }
        const sellerId = product?.seller_id ? String(product.seller_id) : "";
        if (sellerId) {
          const current = sellerSales.get(sellerId) || {
            seller_id: sellerId,
            revenue: 0,
            units: 0,
            orders: new Set<string>(),
          };
          current.revenue += lineRevenue;
          current.units += qty;
          current.orders.add(String(order.id));
          sellerSales.set(sellerId, current);
        }
      }
    }

    const orderCount = orderRows.length;
    const nonCancelled = orderRows.filter((order) => {
      const status = String(order.status || "");
      return status === "confirmed" || status === "delivered";
    }).length;

    const rankedSellers = [...sellerSales.values()]
      .map((item) => ({
        seller_id: item.seller_id,
        revenue: Math.round(item.revenue),
        units: item.units,
        orders: item.orders.size,
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const sellerIds = rankedSellers.map((item) => item.seller_id);
    const { data: sellerProfiles } = sellerIds.length
      ? await client.from("profiles").select("id, full_name").in("id", sellerIds)
      : { data: [] as Array<{ id: string; full_name: string | null }> };
    const sellerNameById = new Map((sellerProfiles ?? []).map((row) => [row.id, row.full_name]));

    return NextResponse.json({
      range: {
        key: range.key,
        label: range.label,
        from: fromIso,
        to: toIso,
      },
      metrics: {
        total_revenue: Math.round(revenue),
        total_orders_in_range: orderCount,
        pending_orders: pendingOrders,
        completed_orders: completedOrders,
        cancelled_orders: cancelledOrders,
        total_orders_all_time: allOrdersCount.count ?? 0,
        total_customers: users.count ?? 0,
        total_sellers: sellers.count ?? 0,
        pending_applications: pendingApps.count ?? 0,
        total_products: products.count ?? 0,
        active_products: activeProducts.count ?? 0,
        out_of_stock_products: outOfStock.count ?? 0,
        low_stock_products: lowStock.count ?? 0,
        average_order_value: nonCancelled > 0 ? Math.round(revenue / nonCancelled) : 0,
        new_customers: newCustomers.count ?? 0,
      },
      series: [...dayMap.entries()].map(([date, value]) => ({
        date,
        revenue: Math.round(value.revenue),
        orders: value.orders,
      })),
      top_products: [...productSales.values()]
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5),
      top_sellers: rankedSellers.map((item) => ({
        ...item,
        name: sellerNameById.get(item.seller_id) || item.seller_id.slice(0, 8),
      })),
      recent_orders: orderRows.slice(0, 8).map((order) => ({
        id: order.id,
        total: order.total,
        status: order.status,
        created_at: order.created_at,
        user_id: order.user_id,
      })),
      recent_applications: recentApps.data ?? [],
      recent_activity: recentAudit.data ?? [],
      source,
      warnings: [
        users.error?.message,
        sellers.error?.message,
        pendingApps.error?.message,
        products.error?.message,
        ordersInRange.error?.message,
        recentApps.error?.message,
        recentAudit.error?.message,
      ].filter(Boolean),
    });
  } catch (error) {
    console.error("Admin overview error:", error);
    return NextResponse.json({ error: "Unable to load admin overview" }, { status: 500 });
  }
}

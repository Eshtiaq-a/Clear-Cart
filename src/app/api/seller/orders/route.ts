import { NextRequest, NextResponse } from "next/server";
import { requireApprovedSeller } from "@/lib/authz";
import { revalidateOrderAndCatalogCache } from "@/lib/cache-tags";
import { isProductUuid } from "@/lib/product-id";
import {
  aggregateSellerOrders,
  type SellerOrderLineInput,
} from "@/lib/seller-orders";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const { supabase, user } = authz;

    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id, name, stock_unit")
      .eq("seller_id", user.id);

    if (productsError) {
      console.error("Seller orders products lookup error:", productsError);
      return NextResponse.json({ error: "Unable to load seller products" }, { status: 500 });
    }

    const sellerProducts = products ?? [];
    if (sellerProducts.length === 0) {
      return NextResponse.json(aggregateSellerOrders([]));
    }

    const productMap = new Map(
      sellerProducts.map((p) => [
        p.id,
        {
          name: p.name || "Product",
          unit: (p.stock_unit === "kg" ? "kg" : "piece") as "piece" | "kg",
        },
      ]),
    );
    const productIds = [...productMap.keys()];

    let client = supabase;
    try {
      client = createSupabaseServiceClient();
    } catch {
      // Fall back to user-scoped session client when service key is absent locally.
    }

    const { data: rawLines, error: linesError } = await client
      .from("order_items")
      .select(`
        id,
        order_id,
        product_id,
        quantity,
        price,
        orders (
          id,
          status,
          created_at,
          delivery_name,
          delivery_phone,
          delivery_address
        )
      `)
      .in("product_id", productIds);

    if (linesError) {
      console.error("Seller orders query error:", linesError);
      return NextResponse.json({
        ...aggregateSellerOrders([]),
        hint: "Order history unavailable until order RLS migration is applied.",
      });
    }

    const orderIds = [
      ...new Set(
        (rawLines ?? [])
          .map((line) => line.order_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];

    const totalLinesByOrder = new Map<string, number>();
    if (orderIds.length > 0) {
      const { data: allOrderLines } = await client
        .from("order_items")
        .select("order_id")
        .in("order_id", orderIds);
      for (const row of allOrderLines ?? []) {
        if (row.order_id) {
          totalLinesByOrder.set(row.order_id, (totalLinesByOrder.get(row.order_id) ?? 0) + 1);
        }
      }
    }

    const normalized: SellerOrderLineInput[] = (rawLines ?? []).flatMap((row) => {
      if (!row.order_id || !row.product_id) return [];
      const orderObj = Array.isArray(row.orders) ? row.orders[0] : row.orders;
      if (!orderObj) return [];
      const meta = productMap.get(row.product_id);
      const orderRecord = orderObj as {
        status?: string | null;
        created_at?: string | null;
        delivery_name?: string | null;
        delivery_phone?: string | null;
        delivery_address?: string | null;
      };
      return [
        {
          id: String(row.id),
          order_id: String(row.order_id),
          product_id: String(row.product_id),
          product_name: meta?.name ?? "Product",
          stock_unit: meta?.unit ?? "piece",
          quantity: Number(row.quantity) || 0,
          price: Number(row.price) || 0,
          order_status: String(orderRecord.status ?? "pending"),
          order_created_at: String(orderRecord.created_at ?? ""),
          delivery_name: orderRecord.delivery_name ?? null,
          delivery_phone: orderRecord.delivery_phone ?? null,
          delivery_address: orderRecord.delivery_address ?? null,
          total_order_lines: totalLinesByOrder.get(String(row.order_id)),
        },
      ];
    });

    return NextResponse.json(aggregateSellerOrders(normalized));
  } catch (error) {
    console.error("Unexpected seller orders GET error:", error);
    return NextResponse.json({ error: "Unable to load seller orders" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const { user } = authz;
    const body = await request.json().catch(() => null);
    const orderId = typeof body?.order_id === "string" ? body.order_id.trim() : "";
    const nextStatus = typeof body?.status === "string" ? body.status.trim() : "";

    if (!isProductUuid(orderId)) {
      return NextResponse.json({ error: "Valid order ID is required" }, { status: 400 });
    }
    if (nextStatus !== "confirmed" && nextStatus !== "delivered") {
      return NextResponse.json(
        { error: "Sellers can transition orders to confirmed or delivered." },
        { status: 400 },
      );
    }

    let service;
    try {
      service = createSupabaseServiceClient();
    } catch {
      return NextResponse.json(
        { error: "Order status update requires server service role configuration." },
        { status: 503 },
      );
    }

    const { data: orderItems, error: itemsError } = await service
      .from("order_items")
      .select("id, product_id, products(seller_id)")
      .eq("order_id", orderId);

    if (itemsError || !orderItems || orderItems.length === 0) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const allOwnedBySeller = orderItems.every((item) => {
      const prod = Array.isArray(item.products) ? item.products[0] : item.products;
      return (prod as { seller_id?: string | null } | null)?.seller_id === user.id;
    });

    if (!allOwnedBySeller) {
      return NextResponse.json(
        { error: "Multi-seller orders are coordinated by Clear Cart marketplace ops." },
        { status: 403 },
      );
    }

    const { data: currentOrder } = await service
      .from("orders")
      .select("id, status")
      .eq("id", orderId)
      .maybeSingle();

    if (!currentOrder) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const allowedTransition =
      (currentOrder.status === "pending" && nextStatus === "confirmed") ||
      (currentOrder.status === "confirmed" && nextStatus === "delivered");

    if (!allowedTransition) {
      return NextResponse.json(
        { error: `Cannot move order from ${currentOrder.status} to ${nextStatus}.` },
        { status: 400 },
      );
    }

    const { error: updateError } = await service
      .from("orders")
      .update({ status: nextStatus })
      .eq("id", orderId);

    if (updateError) {
      console.error("Seller order status update error:", updateError);
      return NextResponse.json({ error: "Unable to update order status" }, { status: 500 });
    }

    revalidateOrderAndCatalogCache();
    return NextResponse.json({ id: orderId, status: nextStatus });
  } catch (error) {
    console.error("Unexpected seller orders PATCH error:", error);
    return NextResponse.json({ error: "Unable to update order" }, { status: 500 });
  }
}

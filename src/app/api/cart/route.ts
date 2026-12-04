import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";

const MAX_CART_LINE_QUANTITY = 100;

export async function GET() {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { data, error } = await authz.supabase
      .from("cart_items")
      .select(`
        id,
        product_id,
        quantity,
        products (
          id,
          name,
          description,
          category,
          original_price,
          discounted_price,
          stock,
          stock_unit,
          image_url,
          expiry_date,
          demand_level,
          price_floor,
          created_at
        )
      `)
      .eq("user_id", authz.user.id);

    if (error) {
      console.error("Cart fetch error:", error);
      return NextResponse.json({ error: "Unable to load cart" }, { status: 500 });
    }

    return NextResponse.json(data ?? []);
  } catch (error) {
    console.error("Unexpected cart fetch error:", error);
    return NextResponse.json({ error: "Unable to load cart" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const productId = typeof (body as { product_id?: unknown }).product_id === "string"
      ? (body as { product_id: string }).product_id.trim()
      : "";
    const quantity = Number((body as { quantity?: unknown }).quantity);

    if (!productId || !Number.isInteger(quantity) || quantity < 1) {
      return NextResponse.json({ error: "Valid product_id and quantity are required" }, { status: 400 });
    }
    if (quantity > MAX_CART_LINE_QUANTITY) {
      return NextResponse.json({ error: "Quantity is too large" }, { status: 400 });
    }

    let product: { id: string; stock: number | string; deleted_at?: string | null } | null = null;
    const withDeleted = await authz.supabase
      .from("products")
      .select("id, stock, deleted_at")
      .eq("id", productId)
      .maybeSingle();

    if (withDeleted.error) {
      const legacy = await authz.supabase
        .from("products")
        .select("id, stock")
        .eq("id", productId)
        .maybeSingle();
      if (legacy.error) {
        console.error("Cart product lookup error:", legacy.error);
        return NextResponse.json({ error: "Unable to add cart item" }, { status: 500 });
      }
      product = legacy.data;
    } else {
      product = withDeleted.data;
    }

    if (!product || product.deleted_at) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    if (Number(product.stock) < quantity) {
      return NextResponse.json({ error: "Requested quantity exceeds available stock" }, { status: 400 });
    }

    const { data: existing } = await authz.supabase
      .from("cart_items")
      .select("id, quantity")
      .eq("user_id", authz.user.id)
      .eq("product_id", productId)
      .maybeSingle();

    const nextQuantity = existing
      ? Number(existing.quantity) + quantity
      : quantity;

    if (nextQuantity > Number(product.stock) || nextQuantity > MAX_CART_LINE_QUANTITY) {
      return NextResponse.json({ error: "Requested quantity exceeds available stock" }, { status: 400 });
    }

    const { data, error } = existing
      ? await authz.supabase
          .from("cart_items")
          .update({ quantity: nextQuantity })
          .eq("id", existing.id)
          .eq("user_id", authz.user.id)
          .select("id, product_id, quantity")
          .single()
      : await authz.supabase
          .from("cart_items")
          .insert({ user_id: authz.user.id, product_id: productId, quantity })
          .select("id, product_id, quantity")
          .single();

    if (error) {
      console.error("Cart item upsert error:", error);
      return NextResponse.json({ error: "Unable to add cart item" }, { status: 500 });
    }

    return NextResponse.json(data, { status: existing ? 200 : 201 });
  } catch (error) {
    console.error("Unexpected cart add error:", error);
    return NextResponse.json({ error: "Unable to add cart item" }, { status: 500 });
  }
}

import { connection, NextRequest, NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";
import { isServerCartRowSellable, type ServerCartRow } from "@/lib/cart-reconcile";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";

const MAX_CART_LINE_QUANTITY = 100;

function emptyCart() {
  return NextResponse.json([]);
}

export async function GET() {
  try {
    await connection();
  } catch (error) {
    console.error("Cart route could not bind to the request:", error);
    return emptyCart();
  }

  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) return emptyCart();

    const primary = await authz.supabase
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
          date_type,
          deleted_at,
          demand_level,
          price_floor,
          created_at
        )
      `)
      .eq("user_id", authz.user.id);

    let rows: ServerCartRow[] = [];
    if (primary.error) {
      const legacy = await authz.supabase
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

      if (legacy.error) {
        console.error("Cart fetch error:", legacy.error.message);
        return emptyCart();
      }
      rows = ((legacy.data ?? []) as unknown as ServerCartRow[]).map((row) => ({
        ...row,
        products: Array.isArray(row.products) ? (row.products[0] ?? null) : row.products,
      }));
    } else {
      rows = ((primary.data ?? []) as unknown as ServerCartRow[]).map((row) => ({
        ...row,
        products: Array.isArray(row.products) ? (row.products[0] ?? null) : row.products,
      }));
    }

    const validRows: ServerCartRow[] = [];
    const zombieIds: string[] = [];

    for (const row of rows) {
      const check = isServerCartRowSellable(row);
      if (check.sellable && check.clampedQuantity) {
        validRows.push({
          ...row,
          quantity: check.clampedQuantity,
        });
      } else if (row.id) {
        zombieIds.push(row.id);
      }
    }

    // Auto-prune expired, deleted, or sold-out zombie items from Postgres cart_items
    // so they never block future checkouts with "<stale item> is not eligible for sale".
    if (zombieIds.length > 0) {
      await authz.supabase
        .from("cart_items")
        .delete()
        .in("id", zombieIds)
        .eq("user_id", authz.user.id);
    }

    return NextResponse.json(validRows);
  } catch (error) {
    console.error("Unexpected cart fetch error:", error);
    return emptyCart();
  }
}

export async function DELETE() {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    await authz.supabase.from("cart_items").delete().eq("user_id", authz.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Unexpected cart clear error:", error);
    return NextResponse.json({ error: "Unable to clear cart" }, { status: 500 });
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

    const productId =
      typeof (body as { product_id?: unknown }).product_id === "string"
        ? (body as { product_id: string }).product_id.trim()
        : "";
    const quantity = Number((body as { quantity?: unknown }).quantity);

    if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: "Valid product_id and quantity are required" }, { status: 400 });
    }
    if (quantity > MAX_CART_LINE_QUANTITY) {
      return NextResponse.json({ error: "Quantity is too large" }, { status: 400 });
    }

    let product: {
      id: string;
      stock: number | string;
      stock_unit?: string | null;
      deleted_at?: string | null;
      name?: string | null;
      description?: string | null;
      category?: string | null;
      expiry_date?: string | null;
      date_type?: string | null;
    } | null = null;

    const withDeleted = await authz.supabase
      .from("products")
      .select("id, stock, stock_unit, deleted_at, name, description, category, expiry_date, date_type")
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
    const unit = product.stock_unit === "kg" ? "kg" : "piece";
    const normalizedQuantity = unit === "kg" ? Math.round(quantity * 100) / 100 : quantity;
    if (unit === "piece" && !Number.isInteger(normalizedQuantity)) {
      return NextResponse.json({ error: "Piece quantities must be whole numbers" }, { status: 400 });
    }
    if (
      !assessExpiryTransparency({
        name: product.name,
        description: product.description,
        category: product.category,
        expiry_date: product.expiry_date,
        date_type: product.date_type,
      }).isPurchasable
    ) {
      return NextResponse.json({ error: "This product is not eligible for sale" }, { status: 400 });
    }
    if (Number(product.stock) < normalizedQuantity) {
      return NextResponse.json({ error: "Requested quantity exceeds available stock" }, { status: 400 });
    }

    const { data: existing } = await authz.supabase
      .from("cart_items")
      .select("id, quantity")
      .eq("user_id", authz.user.id)
      .eq("product_id", productId)
      .maybeSingle();

    const nextQuantity = existing
      ? Number(existing.quantity) + normalizedQuantity
      : normalizedQuantity;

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
          .insert({ user_id: authz.user.id, product_id: productId, quantity: normalizedQuantity })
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

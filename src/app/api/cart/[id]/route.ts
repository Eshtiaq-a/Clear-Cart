import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";
import { isValidStockQuantity } from "@/lib/stock-unit";

const MAX_CART_LINE_QUANTITY = 100;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const body = await request.json().catch(() => null);
    const rawQuantity = Number(
      body && typeof body === "object" ? (body as { quantity?: unknown }).quantity : NaN,
    );
    if (!Number.isFinite(rawQuantity) || rawQuantity <= 0) {
      return NextResponse.json({ error: "Quantity must be greater than 0" }, { status: 400 });
    }
    if (rawQuantity > MAX_CART_LINE_QUANTITY) {
      return NextResponse.json({ error: "Quantity is too large" }, { status: 400 });
    }

    const { data: item, error: itemError } = await authz.supabase
      .from("cart_items")
      .select("id, product_id")
      .eq("id", id)
      .eq("user_id", authz.user.id)
      .maybeSingle();
    if (itemError) {
      console.error("Cart item lookup error:", itemError);
      return NextResponse.json({ error: "Unable to update cart item" }, { status: 500 });
    }
    if (!item) {
      return NextResponse.json({ error: "Cart item not found" }, { status: 404 });
    }

    let product: { stock: number | string; stock_unit?: string | null; deleted_at?: string | null } | null = null;
    const withDeleted = await authz.supabase
      .from("products")
      .select("stock, stock_unit, deleted_at")
      .eq("id", item.product_id)
      .maybeSingle();
    if (withDeleted.error) {
      const legacy = await authz.supabase
        .from("products")
        .select("stock")
        .eq("id", item.product_id)
        .maybeSingle();
      if (legacy.error) {
        console.error("Cart stock lookup error:", legacy.error);
        return NextResponse.json({ error: "Unable to update cart item" }, { status: 500 });
      }
      product = legacy.data;
    } else {
      product = withDeleted.data;
    }

    const unit = product?.stock_unit === "kg" ? "kg" : "piece";
    const quantity = unit === "kg" ? Math.round(rawQuantity * 100) / 100 : rawQuantity;
    if (!isValidStockQuantity(quantity, unit)) {
      return NextResponse.json(
        {
          error:
            unit === "kg"
              ? "Quantity in kg supports up to 2 decimal places"
              : "Quantity must be a positive whole number",
        },
        { status: 400 },
      );
    }

    if (!product || product.deleted_at || quantity > Number(product.stock)) {
      return NextResponse.json({ error: "Requested quantity exceeds available stock" }, { status: 400 });
    }

    const { data, error } = await authz.supabase
      .from("cart_items")
      .update({ quantity })
      .eq("id", id)
      .eq("user_id", authz.user.id)
      .select("id, product_id, quantity")
      .single();
    if (error) {
      console.error("Cart quantity update error:", error);
      return NextResponse.json({ error: "Unable to update cart item" }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected cart update error:", error);
    return NextResponse.json({ error: "Unable to update cart item" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { error } = await authz.supabase
      .from("cart_items")
      .delete()
      .eq("id", id)
      .eq("user_id", authz.user.id);

    if (error) {
      console.error("Cart item delete error:", error);
      return NextResponse.json({ error: "Unable to remove cart item" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Unexpected cart delete error:", error);
    return NextResponse.json({ error: "Unable to remove cart item" }, { status: 500 });
  }
}

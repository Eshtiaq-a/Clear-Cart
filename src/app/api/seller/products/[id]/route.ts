import { NextRequest, NextResponse } from "next/server";
import { requireApprovedSeller } from "@/lib/authz";
import { revalidateCatalogCache } from "@/lib/cache-tags";
import { validateExpiryTransparencyFields } from "@/lib/expiry-transparency";
import { computeRestockedAmount } from "@/lib/seller-restock";
import { isValidStockQuantity, normalizeStockUnit } from "@/lib/stock-unit";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const { supabase, user } = authz;

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, seller_id, deleted_at, name, description, category, stock, expiry_date, date_type, manufacturing_date, storage_instructions, product_condition, batch_code, stock_unit, category_override_confirmed")
      .eq("id", id)
      .maybeSingle();

    let fallbackOwned: {
      id: string;
      seller_id: string | null;
      deleted_at?: string | null;
      category?: string | null;
      stock?: number | null;
      expiry_date?: string | null;
    } | null = null;

    if (productError) {
      console.error("Seller product ownership lookup error:", productError);
      // Older schemas may lack transparency columns — retry a minimal ownership check.
      const fallback = await supabase
        .from("products")
        .select("id, seller_id, deleted_at, category, stock, expiry_date")
        .eq("id", id)
        .maybeSingle();
      if (fallback.error || !fallback.data || fallback.data.deleted_at) {
        return NextResponse.json({ error: "Unable to update product" }, { status: 500 });
      }
      if (fallback.data.seller_id !== user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      fallbackOwned = fallback.data;
    }

    const owned = product ?? fallbackOwned;
    if (owned) {
      if (owned.deleted_at) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      if (owned.seller_id !== user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const body = await request.json();
    const update: Record<string, unknown> = {};

    if (body.original_price !== undefined) {
      const originalPrice = Number(body.original_price);
      if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
        return NextResponse.json({ error: "Enter a valid original price" }, { status: 400 });
      }
      update.original_price = originalPrice;
    }

    if (body.discounted_price !== undefined) {
      const discountedPrice = Number(body.discounted_price);
      if (!Number.isFinite(discountedPrice) || discountedPrice < 0) {
        return NextResponse.json({ error: "Enter a valid discounted price" }, { status: 400 });
      }
      update.discounted_price = discountedPrice;
    }

    if (body.stock !== undefined && body.add_stock !== undefined) {
      return NextResponse.json(
        { error: "Supply either stock or add_stock, not both." },
        { status: 400 },
      );
    }

    if (body.add_stock !== undefined) {
      const unit = body.stock_unit === "kg" || body.stock_unit === "piece"
        ? body.stock_unit
        : (owned && "stock_unit" in owned && owned.stock_unit === "kg" ? "kg" : "piece");
      const restocked = computeRestockedAmount({
        currentStock: owned?.stock ?? 0,
        addStock: body.add_stock,
        stockUnit: unit,
      });
      if (!restocked.ok) {
        return NextResponse.json({ error: restocked.error }, { status: 400 });
      }
      update.stock = restocked.nextStock;
    }

    if (body.stock !== undefined) {
      const stock = Number(body.stock);
      const unit = body.stock_unit === "kg" || body.stock_unit === "piece"
        ? body.stock_unit
        : (owned && "stock_unit" in owned && owned.stock_unit === "kg" ? "kg" : "piece");
      if (!isValidStockQuantity(stock, unit)) {
        return NextResponse.json({
          error: unit === "kg"
            ? "Enter stock in kg (up to 2 decimal places)."
            : "Piece stock must be a whole number.",
        }, { status: 400 });
      }
      update.stock = stock;
    }

    if (body.stock_unit !== undefined) {
      if (body.stock_unit !== "piece" && body.stock_unit !== "kg") {
        return NextResponse.json({ error: "Stock unit must be piece or kg" }, { status: 400 });
      }
      update.stock_unit = normalizeStockUnit(body.stock_unit);
    }

    const expiryFieldsTouched = [
      "expiry_date",
      "date_type",
      "storage_instructions",
      "product_condition",
      "manufacturing_date",
      "batch_code",
    ].some((key) => body[key] !== undefined);

    if (expiryFieldsTouched) {
      const richOwned = product ?? null;
      const existingCategory = typeof owned?.category === "string" ? owned.category : "";
      const validated = validateExpiryTransparencyFields({
        category: existingCategory,
        expiry_date: body.expiry_date !== undefined ? body.expiry_date : owned?.expiry_date,
        date_type: body.date_type !== undefined ? body.date_type : richOwned?.date_type,
        storage_instructions: body.storage_instructions !== undefined
          ? body.storage_instructions
          : richOwned?.storage_instructions,
        product_condition: body.product_condition !== undefined
          ? body.product_condition
          : richOwned?.product_condition,
        manufacturing_date: body.manufacturing_date !== undefined
          ? body.manufacturing_date
          : richOwned?.manufacturing_date,
        batch_code: body.batch_code !== undefined ? body.batch_code : richOwned?.batch_code,
        name: typeof richOwned?.name === "string" ? richOwned.name : "",
        description: typeof richOwned?.description === "string" ? richOwned.description : "",
        category_change_confirmed: body.confirm_category_change === true
          || richOwned?.category_override_confirmed === true,
      });
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }
      if (body.expiry_date !== undefined) update.expiry_date = validated.values.expiry_date;
      if (body.date_type !== undefined) update.date_type = validated.values.date_type;
      if (body.storage_instructions !== undefined) {
        update.storage_instructions = validated.values.storage_instructions;
      }
      if (body.product_condition !== undefined) {
        update.product_condition = validated.values.product_condition;
      }
      if (body.manufacturing_date !== undefined) {
        update.manufacturing_date = validated.values.manufacturing_date;
      }
      if (body.batch_code !== undefined) update.batch_code = validated.values.batch_code;
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: "No product changes supplied" }, { status: 400 });
    }

    const { data: existingProduct, error: existingProductError } = await supabase
      .from("products")
      .select("original_price, discounted_price, price_floor")
      .eq("id", id)
      .eq("seller_id", user.id)
      .maybeSingle();
    if (existingProductError) {
      console.error("Seller product price lookup error:", existingProductError);
      return NextResponse.json({ error: "Unable to update product" }, { status: 500 });
    }
    if (!existingProduct) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const nextOriginalPrice = update.original_price !== undefined
      ? Number(update.original_price)
      : Number(existingProduct.original_price);
    const nextDiscountedPrice = update.discounted_price !== undefined
      ? Number(update.discounted_price)
      : Number(existingProduct.discounted_price);
    if (
      nextDiscountedPrice < 0
      || nextDiscountedPrice > nextOriginalPrice
    ) {
      return NextResponse.json({
        error: "Discounted price must be between 0 and the original price",
      }, { status: 400 });
    }

    const priceFloor = Number(existingProduct.price_floor);
    if (
      update.discounted_price !== undefined
      && Number.isFinite(priceFloor)
      && priceFloor > 0
      && nextDiscountedPrice < priceFloor
    ) {
      return NextResponse.json({
        error: `Discounted price cannot go below your minimum price floor (৳${priceFloor})`,
      }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("products")
      .update(update)
      .eq("id", id)
      .eq("seller_id", user.id)
      .select("id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, created_at")
      .single();

    if (error) {
      // Retry without transparency columns when migration 011 is not applied yet.
      const legacyUpdate = { ...update };
      delete legacyUpdate.date_type;
      delete legacyUpdate.storage_instructions;
      delete legacyUpdate.product_condition;
      delete legacyUpdate.manufacturing_date;
      delete legacyUpdate.batch_code;
      const legacy = await supabase
        .from("products")
        .update(legacyUpdate)
        .eq("id", id)
        .eq("seller_id", user.id)
        .select("id, seller_id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, created_at")
        .single();
      if (legacy.error) {
        console.error("Seller product update error:", error, legacy.error);
        return NextResponse.json({ error: "Unable to update product" }, { status: 500 });
      }
      revalidateCatalogCache();
      return NextResponse.json(legacy.data);
    }

    revalidateCatalogCache();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected seller product update error:", error);
    return NextResponse.json({ error: "Unable to update product" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { data, error } = await authz.supabase.rpc("seller_soft_delete_product", {
      p_product_id: id,
    });

    if (error) {
      // Fallback soft-delete when RPC is not migrated yet.
      const { data: product, error: lookupError } = await authz.supabase
        .from("products")
        .select("id, seller_id")
        .eq("id", id)
        .maybeSingle();
      if (lookupError) {
        return NextResponse.json({ error: "Unable to delete product" }, { status: 500 });
      }
      if (!product) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      if (product.seller_id !== authz.user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const { error: updateError } = await authz.supabase
        .from("products")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id)
        .eq("seller_id", authz.user.id);

      if (updateError) {
        console.error("Seller product soft-delete fallback error:", updateError, error);
        return NextResponse.json(
          { error: error.message || "Unable to delete product. Run migrations/008_admin_seller_applications.sql." },
          { status: 500 },
        );
      }
      revalidateCatalogCache();
      return NextResponse.json({ id, deleted: true });
    }

    revalidateCatalogCache();
    return NextResponse.json({ ...(data as object), deleted: true });
  } catch (error) {
    console.error("Unexpected seller product delete error:", error);
    return NextResponse.json({ error: "Unable to delete product" }, { status: 500 });
  }
}

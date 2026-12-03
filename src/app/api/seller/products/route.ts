import { NextRequest, NextResponse } from "next/server";
import { requireApprovedSeller } from "@/lib/authz";
import { validateExpiryTransparencyFields } from "@/lib/expiry-transparency";
import { resolveProductImageUrl } from "@/lib/product-image";
import { isValidStockQuantity, normalizeStockUnit } from "@/lib/stock-unit";

function supabaseErrorMessage(error: { message?: string; details?: string; hint?: string; code?: string } | null): string {
  if (!error) return "Unable to create product";
  return [error.message, error.details, error.hint].filter(Boolean).join(" — ")
    || "Unable to create product";
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET() {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) return jsonError(authz.error, authz.status);
    const { supabase, user } = authz;

    const { data, error } = await supabase
      .from("products")
      .select("id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at, deleted_at")
      .eq("seller_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Seller products fetch error:", error);
      const fallback = await supabase
        .from("products")
        .select("id, seller_id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, demand_level, price_floor, created_at")
        .eq("seller_id", user.id)
        .order("created_at", { ascending: false });
      if (fallback.error) {
        return jsonError(
          supabaseErrorMessage(fallback.error) || "Unable to load seller products",
          500,
        );
      }
      return NextResponse.json(
        (fallback.data ?? []).map((row) => ({ ...row, stock_unit: "piece" })),
      );
    }

    return NextResponse.json(data ?? []);
  } catch (error) {
    console.error("Unexpected seller products fetch error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Unable to load seller products",
      500,
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) return jsonError(authz.error, authz.status);
    const { supabase, user } = authz;

    const body = await request.json();
    const {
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
      storage_instructions,
      product_condition,
      manufacturing_date,
      batch_code,
      demand_level,
      price_floor,
    } = body;

    if (
      !name?.trim()
      || !description?.trim()
      || !category?.trim()
      || original_price === undefined
      || original_price === null
      || original_price === ""
      || discounted_price === undefined
      || discounted_price === null
      || discounted_price === ""
      || stock === undefined
      || stock === null
      || stock === ""
    ) {
      return jsonError(
        "Name, description, category, prices, and stock are required",
        400,
      );
    }

    const originalPrice = Number(original_price);
    const discountedPrice = Number(discounted_price);
    const stockValue = Number(stock);
    const stockUnit = normalizeStockUnit(stock_unit);
    const priceFloor = price_floor === "" || price_floor === undefined || price_floor === null
      ? 0
      : Number(price_floor);
    const demandLevel = ["low", "medium", "high"].includes(demand_level)
      ? demand_level
      : "medium";
    const imageUrl = resolveProductImageUrl(
      typeof image_url === "string" ? image_url : "",
    );

    if (
      !Number.isFinite(originalPrice)
      || !Number.isFinite(discountedPrice)
      || originalPrice <= 0
      || discountedPrice < 0
      || discountedPrice > originalPrice
      || !isValidStockQuantity(stockValue, stockUnit)
      || !Number.isFinite(priceFloor)
      || priceFloor < 0
    ) {
      return jsonError(
        stockUnit === "kg"
          ? "Enter valid prices and stock in kg (up to 2 decimal places). Discounted price cannot be higher than original."
          : "Enter valid prices and a non-negative whole-number stock in pieces. Discounted price cannot be higher than original.",
        400,
      );
    }

    if (priceFloor > originalPrice) {
      return jsonError("Price floor cannot be higher than the original price", 400);
    }

    const expiryValidation = validateExpiryTransparencyFields({
      category: category.trim(),
      expiry_date,
      date_type,
      storage_instructions,
      product_condition,
      manufacturing_date,
      batch_code,
    });
    if (!expiryValidation.ok) {
      return jsonError(expiryValidation.error, 400);
    }
    const expiryFields = expiryValidation.values;

    const fullPayload = {
      seller_id: user.id,
      name: name.trim(),
      description: description.trim(),
      category: category.trim(),
      original_price: originalPrice,
      discounted_price: discountedPrice,
      stock: stockValue,
      stock_unit: stockUnit,
      image_url: imageUrl,
      expiry_date: expiryFields.expiry_date,
      date_type: expiryFields.date_type,
      storage_instructions: expiryFields.storage_instructions,
      product_condition: expiryFields.product_condition,
      manufacturing_date: expiryFields.manufacturing_date,
      batch_code: expiryFields.batch_code,
      demand_level: demandLevel,
      price_floor: priceFloor,
    };

    const withoutTransparency = {
      seller_id: user.id,
      name: fullPayload.name,
      description: fullPayload.description,
      category: fullPayload.category,
      original_price: originalPrice,
      discounted_price: discountedPrice,
      stock: stockValue,
      stock_unit: stockUnit,
      image_url: imageUrl,
      expiry_date: expiryFields.expiry_date,
      demand_level: demandLevel,
      price_floor: priceFloor,
    };

    // Try richest payload first, then fall back for older schemas.
    const attempts: Array<Record<string, unknown>> = [
      fullPayload,
      withoutTransparency,
      {
        seller_id: user.id,
        name: fullPayload.name,
        description: fullPayload.description,
        category: fullPayload.category,
        original_price: originalPrice,
        discounted_price: discountedPrice,
        stock: Number.isInteger(stockValue) ? stockValue : Math.ceil(stockValue),
        image_url: fullPayload.image_url,
        expiry_date: expiryFields.expiry_date,
        demand_level: demandLevel,
        price_floor: priceFloor,
      },
      {
        seller_id: user.id,
        name: fullPayload.name,
        description: fullPayload.description,
        category: fullPayload.category,
        original_price: originalPrice,
        discounted_price: discountedPrice,
        stock: Number.isInteger(stockValue) ? stockValue : Math.ceil(stockValue),
        image_url: fullPayload.image_url,
      },
    ];

    let lastError: { message?: string; details?: string; hint?: string; code?: string } | null = null;
    let created: Record<string, unknown> | null = null;

    for (const payload of attempts) {
      const result = await supabase
        .from("products")
        .insert(payload)
        .select("*")
        .single();

      if (!result.error && result.data) {
        const row = result.data as unknown as Record<string, unknown>;
        created = {
          ...row,
          stock_unit: (typeof row.stock_unit === "string" ? row.stock_unit : null) ?? stockUnit,
        };
        break;
      }

      lastError = result.error;
      console.warn("Seller product insert attempt failed:", result.error, payload);
    }

    if (!created) {
      console.error("Seller product create error:", lastError);
      return jsonError(supabaseErrorMessage(lastError), 500);
    }

    // Embeddings are intentionally NOT generated here.
    // Importing @xenova/transformers in this route crashed the entire
    // /api/seller/products handler on Vercel (HTTP 500, empty body).
    // Use `npm run backfill:embeddings` when recommendations need refresh.

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Unexpected seller product create error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Unable to create product",
      500,
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { resolveProductImageUrl } from "@/lib/product-image";
import { isValidStockQuantity, normalizeStockUnit } from "@/lib/stock-unit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    const { data, error } = await supabase
      .from("products")
      .select("id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at")
      .eq("seller_id", user.id)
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
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("Unauthorized", 401);
    }

    const metadataName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : null;

    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("full_name, is_seller")
      .eq("id", user.id)
      .maybeSingle();

    // Guarantee a seller profile exists before RLS insert checks run.
    if (!existingProfile) {
      const { error: profileInsertError } = await supabase
        .from("profiles")
        .insert({
          id: user.id,
          full_name: metadataName,
          is_seller: true,
        });
      if (profileInsertError) {
        console.error("Seller profile insert error:", profileInsertError);
        return jsonError(
          profileInsertError.message || "Unable to create seller profile",
          500,
        );
      }
    } else if (existingProfile.is_seller !== true) {
      const { error: profileUpdateError } = await supabase
        .from("profiles")
        .update({
          is_seller: true,
          full_name: existingProfile.full_name ?? metadataName,
        })
        .eq("id", user.id);
      if (profileUpdateError) {
        console.error("Seller profile update error:", profileUpdateError);
        return jsonError(
          profileUpdateError.message || "Unable to verify seller profile",
          500,
        );
      }
    }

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
    const expiryDate =
      typeof expiry_date === "string" && expiry_date.trim()
        ? expiry_date.trim()
        : null;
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
      expiry_date: expiryDate,
      demand_level: demandLevel,
      price_floor: priceFloor,
    };

    // Try richest payload first, then fall back for older schemas.
    const attempts: Array<Record<string, unknown>> = [
      fullPayload,
      (({ stock_unit: _u, ...rest }) => rest)(fullPayload),
      {
        seller_id: user.id,
        name: fullPayload.name,
        description: fullPayload.description,
        category: fullPayload.category,
        original_price: originalPrice,
        discounted_price: discountedPrice,
        stock: Number.isInteger(stockValue) ? stockValue : Math.ceil(stockValue),
        image_url: fullPayload.image_url,
        expiry_date: expiryDate,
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

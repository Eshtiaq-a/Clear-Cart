import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateEmbedding, productEmbeddingText } from "@/lib/embeddings";
import { isValidStockQuantity, normalizeStockUnit } from "@/lib/stock-unit";

const EMBEDDING_TIMEOUT_MS = 8_000;

async function tryGenerateEmbedding(text: string): Promise<number[] | null> {
  try {
    const embedding = await Promise.race([
      generateEmbedding(text),
      new Promise<never>((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Embedding timed out")),
          EMBEDDING_TIMEOUT_MS,
        );
        if (typeof timer === "object" && "unref" in timer) {
          timer.unref();
        }
      }),
    ]);
    return embedding;
  } catch (error) {
    console.warn("Seller product embedding skipped:", error);
    return null;
  }
}

function supabaseErrorMessage(error: { message?: string; details?: string; hint?: string; code?: string } | null): string {
  if (!error) return "Unable to create product";
  return [error.message, error.details, error.hint].filter(Boolean).join(" — ")
    || "Unable to create product";
}

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
        return NextResponse.json({ error: "Unable to load seller products" }, { status: 500 });
      }
      return NextResponse.json(
        (fallback.data ?? []).map((row) => ({ ...row, stock_unit: "piece" })),
      );
    }

    return NextResponse.json(data ?? []);
  } catch (error) {
    console.error("Unexpected seller products fetch error:", error);
    return NextResponse.json({ error: "Unable to load seller products" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const metadataName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : null;

    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();

    // Guarantee a seller profile exists before RLS insert checks run.
    const { error: profileUpsertError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          full_name: existingProfile?.full_name ?? metadataName,
          is_seller: true,
        },
        { onConflict: "id" },
      );

    if (profileUpsertError) {
      console.error("Seller profile ensure error:", profileUpsertError);
      return NextResponse.json(
        { error: profileUpsertError.message || "Unable to verify seller profile" },
        { status: 500 },
      );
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
      || !image_url?.trim()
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
      return NextResponse.json(
        { error: "Name, description, category, prices, stock, and image URL are required" },
        { status: 400 },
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
      return NextResponse.json(
        {
          error: stockUnit === "kg"
            ? "Enter valid prices and stock in kg (up to 2 decimal places). Discounted price cannot be higher than original."
            : "Enter valid prices and a non-negative whole-number stock in pieces. Discounted price cannot be higher than original.",
        },
        { status: 400 },
      );
    }

    if (priceFloor > originalPrice) {
      return NextResponse.json(
        { error: "Price floor cannot be higher than the original price" },
        { status: 400 },
      );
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
      image_url: image_url.trim(),
      expiry_date: expiryDate,
      demand_level: demandLevel,
      price_floor: priceFloor,
    };

    const selectFull =
      "id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at";
    const selectLegacy =
      "id, seller_id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, demand_level, price_floor, created_at";
    const selectMinimal =
      "id, seller_id, name, description, category, original_price, discounted_price, stock, image_url, created_at";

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
      const selectColumns = "stock_unit" in payload
        ? selectFull
        : "expiry_date" in payload
          ? selectLegacy
          : selectMinimal;

      const result = await supabase
        .from("products")
        .insert(payload)
        .select(selectColumns)
        .single();

      if (!result.error && result.data) {
        const row = result.data as Record<string, unknown>;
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
      return NextResponse.json(
        { error: supabaseErrorMessage(lastError) },
        { status: 500 },
      );
    }

    const productId = String(created.id);
    void (async () => {
      const embedding = await tryGenerateEmbedding(
        productEmbeddingText(fullPayload.name, fullPayload.description),
      );
      if (!embedding) return;
      const { error: embeddingError } = await supabase
        .from("products")
        .update({ embedding })
        .eq("id", productId);
      if (embeddingError) {
        console.warn("Seller product embedding update skipped:", embeddingError);
      }
    })();

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Unexpected seller product create error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to create product",
      },
      { status: 500 },
    );
  }
}

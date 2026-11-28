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

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("is_seller")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Seller profile fetch error:", profileError);
      return NextResponse.json({ error: "Unable to verify seller profile" }, { status: 500 });
    }

    if (!profile?.is_seller) {
      return NextResponse.json({ error: "Become a seller before creating products" }, { status: 403 });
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
      ? null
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
      || (priceFloor !== null && (!Number.isFinite(priceFloor) || priceFloor < 0))
    ) {
      return NextResponse.json(
        {
          error: stockUnit === "kg"
            ? "Enter valid prices and stock in kg (up to 2 decimal places)"
            : "Enter valid prices and a non-negative whole-number stock in pieces",
        },
        { status: 400 },
      );
    }

    const basePayload = {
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

    const selectColumns =
      "id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at";

    // Create the product first so the Add button never hangs on model download.
    let insertResult = await supabase
      .from("products")
      .insert(basePayload)
      .select(selectColumns)
      .single();

    // Older DBs without stock_unit still accept the create.
    if (insertResult.error && /stock_unit/i.test(insertResult.error.message || "")) {
      const { stock_unit: _ignored, ...legacyPayload } = basePayload;
      insertResult = await supabase
        .from("products")
        .insert(legacyPayload)
        .select(
          "id, seller_id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, demand_level, price_floor, created_at",
        )
        .single();
      if (!insertResult.error && insertResult.data) {
        insertResult = {
          ...insertResult,
          data: { ...insertResult.data, stock_unit: stockUnit },
        };
      }
    }

    if (insertResult.error) {
      console.error("Seller product create error:", insertResult.error);
      return NextResponse.json(
        { error: insertResult.error.message || "Unable to create product" },
        { status: 500 },
      );
    }

    // Best-effort embedding after insert (timeout-safe, never fails the create).
    const productId = insertResult.data.id;
    void (async () => {
      const embedding = await tryGenerateEmbedding(
        productEmbeddingText(basePayload.name, basePayload.description),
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

    return NextResponse.json(insertResult.data, { status: 201 });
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

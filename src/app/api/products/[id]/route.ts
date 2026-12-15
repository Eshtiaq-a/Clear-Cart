import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDemoProductById } from "@/lib/demo-catalog";
import { mapProductRow } from "@/lib/map-product";
import { isInvalidUuidError, isProductUuid } from "@/lib/product-id";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);
    const { data, error } = await supabase
      .from("products")
      .select("id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      const legacy = await supabase
        .from("products")
        .select("id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at")
        .eq("id", id)
        .maybeSingle();
      if (!legacy.error && legacy.data) {
        return NextResponse.json(mapProductRow(legacy.data), {
          headers: { "x-lastcall-catalog": "supabase" },
        });
      }
      console.error("Supabase product detail error:", error.message, error.code, error.details, error.hint);
      if (isInvalidUuidError(error) || isInvalidUuidError(legacy.error)) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      const demo = getDemoProductById(id);
      if (demo && process.env.NODE_ENV !== "production") {
        return NextResponse.json(demo, {
          headers: { "x-lastcall-catalog": "demo-seed" },
        });
      }
      return NextResponse.json({ error: "Unable to load product" }, { status: 500 });
    }

    if (!data) {
      if (process.env.NODE_ENV !== "production") {
        const demo = getDemoProductById(id);
        if (demo) {
          return NextResponse.json(demo, {
            headers: { "x-lastcall-catalog": "demo-seed" },
          });
        }
      }
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const product = mapProductRow(data);
    if (data.seller_id) {
      const seller = await supabase
        .from("public_sellers")
        .select("display_name")
        .eq("id", data.seller_id)
        .maybeSingle();
      if (!seller.error && seller.data?.display_name) {
        product.seller = { name: seller.data.display_name, verified: false };
      }
    }

    return NextResponse.json(product, {
      headers: { "x-lastcall-catalog": "supabase" },
    });
  } catch (error) {
    console.error("Unexpected product detail error:", error);
    if (process.env.NODE_ENV !== "production") {
      const demo = getDemoProductById(id);
      if (demo) {
        return NextResponse.json(demo, {
          headers: { "x-lastcall-catalog": "demo-seed" },
        });
      }
    }
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }
}

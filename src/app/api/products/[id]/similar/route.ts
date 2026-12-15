import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { mapProductRow, type ProductRow } from "@/lib/map-product";
import { isProductUuid } from "@/lib/product-id";
import { isPublicCatalogProduct } from "@/lib/public-catalog-guards";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

const PRODUCT_COLUMNS =
  "id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!isProductUuid(id)) {
      return NextResponse.json([]);
    }
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);

    const { data: rpcData, error: rpcError } = await supabase.rpc("find_similar_products", {
      p_product_id: id,
      p_limit: 4,
    });

    if (!rpcError) {
      const similarProducts = ((rpcData ?? []) as ProductRow[])
        .map((row) => mapProductRow(row))
        .filter((product) => isPublicCatalogProduct(product));
      return NextResponse.json(similarProducts);
    }

    console.warn("Similar products RPC unavailable, using category fallback:", rpcError.message);
    const { data: current, error: currentError } = await supabase
      .from("products")
      .select("id, category")
      .eq("id", id)
      .maybeSingle();

    if (currentError || !current?.category) {
      return NextResponse.json([]);
    }

    const { data: rows, error: listError } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("category", current.category)
      .neq("id", id)
      .is("deleted_at", null)
      .limit(8);

    if (listError) {
      const legacy = await supabase
        .from("products")
        .select("id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, created_at")
        .eq("category", current.category)
        .neq("id", id)
        .limit(8);
      if (legacy.error) return NextResponse.json([]);
      const products = ((legacy.data ?? []) as ProductRow[])
        .map((row) => mapProductRow(row))
        .filter((product) => isPublicCatalogProduct(product))
        .slice(0, 4);
      return NextResponse.json(products);
    }

    const products = ((rows ?? []) as ProductRow[])
      .map((row) => mapProductRow(row))
      .filter((product) => isPublicCatalogProduct(product))
      .slice(0, 4);
    return NextResponse.json(products);
  } catch (error) {
    console.error("Unexpected similar products error:", error);
    return NextResponse.json([]);
  }
}

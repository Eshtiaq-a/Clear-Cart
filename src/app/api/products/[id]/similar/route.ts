import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { mapProductRow, type ProductRow } from "@/lib/map-product";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);
    const { data, error } = await supabase.rpc("find_similar_products", {
      p_product_id: id,
      p_limit: 4,
    });

    if (error) {
      console.error("Similar products search error:", error);
      return NextResponse.json({ error: "Unable to load similar products" }, { status: 500 });
    }

    const similarProducts = (data ?? []) as ProductRow[];
    return NextResponse.json(similarProducts.map((row) => mapProductRow(row)));
  } catch (error) {
    console.error("Unexpected similar products error:", error);
    return NextResponse.json({ error: "Unable to load similar products" }, { status: 500 });
  }
}

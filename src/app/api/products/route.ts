import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDemoCatalog, getDemoProductsByCategory } from "@/lib/demo-catalog";
import { mapProductRow } from "@/lib/map-product";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

function demoResponse(category?: string | null) {
  const products = category
    ? getDemoProductsByCategory(category)
    : getDemoCatalog();
  return NextResponse.json(products, {
    headers: { "x-lastcall-catalog": "demo-seed" },
  });
}

export async function GET(request: NextRequest) {
  const category = request.nextUrl.searchParams.get("category")?.trim();

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);

    let query = supabase
      .from("products")
      .select("id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor, created_at")
      .order("created_at", { ascending: false })
      .limit(50);

    if (category) {
      query = query.eq("category", category);
    }

    const { data, error } = await query;
    if (error) {
      console.error("Supabase products list error — falling back to demo catalog:", error);
      return demoResponse(category);
    }

    const today = new Date();
    const todayKey = [
      today.getUTCFullYear(),
      String(today.getUTCMonth() + 1).padStart(2, "0"),
      String(today.getUTCDate()).padStart(2, "0"),
    ].join("-");

    const products = (data ?? [])
      .filter((row) => !row.expiry_date || row.expiry_date >= todayKey)
      .map((row) => mapProductRow(row));

    if (products.length === 0) {
      return demoResponse(category);
    }

    return NextResponse.json(products, {
      headers: { "x-lastcall-catalog": "supabase" },
    });
  } catch (error) {
    console.error("Unexpected products list error — falling back to demo catalog:", error);
    return demoResponse(category);
  }
}

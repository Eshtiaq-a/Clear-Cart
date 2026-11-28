import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("orders")
      .select(`
        id,
        total,
        status,
        created_at,
        order_items (
          id,
          product_id,
          quantity,
          price,
          original_price,
          products (
            name,
            image_url,
            original_price,
            category
          )
        )
      `)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      // Fallback when original_price column is not migrated yet.
      console.error("Orders fetch error (with original_price):", error);
      const fallback = await supabase
        .from("orders")
        .select(`
          id,
          total,
          status,
          created_at,
          order_items (
            id,
            product_id,
            quantity,
            price,
            products (
              name,
              image_url,
              original_price,
              category
            )
          )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (fallback.error) {
        console.error("Orders fetch error:", fallback.error);
        return NextResponse.json({ error: "Unable to load orders" }, { status: 500 });
      }
      return NextResponse.json(fallback.data ?? []);
    }

    return NextResponse.json(data ?? []);
  } catch (error) {
    console.error("Unexpected orders fetch error:", error);
    return NextResponse.json({ error: "Unable to load orders" }, { status: 500 });
  }
}

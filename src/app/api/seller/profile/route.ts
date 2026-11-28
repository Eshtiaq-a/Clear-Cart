import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function PATCH() {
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

    const { data: existing } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();

    // Upsert so "Become a seller" works even if the profile row is missing.
    const { data, error } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          full_name: existing?.full_name ?? metadataName,
          is_seller: true,
        },
        { onConflict: "id" },
      )
      .select("id, full_name, is_seller")
      .single();

    if (error) {
      console.error("Seller profile upsert error:", error);
      return NextResponse.json(
        { error: error.message || "Unable to update seller profile" },
        { status: 500 },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected seller profile update error:", error);
    return NextResponse.json({ error: "Unable to update seller profile" }, { status: 500 });
  }
}

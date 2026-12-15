import { connection, NextResponse } from "next/server";
import { emptyRetentionHome, loadRetentionHome } from "@/lib/retention-home";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    await connection();
  } catch (error) {
    console.error("Retention home could not bind to the request:", error);
    return NextResponse.json(emptyRetentionHome());
  }

  try {
    const supabase = await createSupabaseServerClient();
    const payload = await loadRetentionHome(supabase);
    return NextResponse.json(payload);
  } catch (error) {
    console.error("Retention home skipped:", error);
    return NextResponse.json(emptyRetentionHome());
  }
}

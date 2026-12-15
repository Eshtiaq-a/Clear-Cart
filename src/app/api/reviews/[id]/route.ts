import { connection, NextResponse } from "next/server";
import { isProductUuid } from "@/lib/product-id";
import { normalizeRating, sanitizeReviewBody } from "@/lib/reviews";
import { isMissingSchema } from "@/lib/schema-availability";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) return NextResponse.json({ error: "Review not found" }, { status: 404 });
  try {
    await connection();
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to edit your review." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const rating = normalizeRating(body?.rating);
    const text = sanitizeReviewBody(body?.body);
    if (rating === null || !text.ok) {
      return NextResponse.json({ error: text.ok ? "Choose a rating from 1 to 5." : text.error }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("product_reviews")
      .update({ rating, body: text.body })
      .eq("id", id)
      .eq("reviewer_id", user.id)
      .select("id")
      .maybeSingle();
    if (error) {
      if (isMissingSchema(error)) return NextResponse.json({ available: false });
      console.warn("Review update skipped:", error.message);
      return NextResponse.json({ error: "Unable to update that review." }, { status: 400 });
    }
    if (!data) return NextResponse.json({ error: "You can only edit your own review." }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn("Review update failed:", error);
    return NextResponse.json({ available: false });
  }
}

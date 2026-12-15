import { NextRequest, NextResponse } from "next/server";
import { clientRateKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const productId = typeof body?.product_id === "string" ? body.product_id.trim() : "";
    const eventType = body?.event_type === "cart_add" ? "cart_add" : body?.event_type === "view" ? "view" : "";
    const visitorKey = typeof body?.visitor_key === "string" ? body.visitor_key.trim().slice(0, 120) : "";

    const limit = rateLimit(clientRateKey(request, "product-events"), 30, 10 * 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

    if (!productId || !eventType || !visitorKey) {
      return NextResponse.json(
        { error: "product_id, event_type, and visitor_key are required" },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id")
      .eq("id", productId)
      .maybeSingle();

    if (productError) {
      console.error("Product event lookup error:", productError);
      return NextResponse.json({ error: "Unable to record event" }, { status: 500 });
    }
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const recorded = await supabase.rpc("record_product_event", {
      p_product_id: productId,
      p_event_type: eventType,
      p_visitor_key: visitorKey,
    });
    if (!recorded.error) {
      return NextResponse.json({ ok: true, deduped: Boolean(recorded.data?.deduped) }, { status: 201 });
    }

    const { error } = await supabase.from("product_events").insert({
      product_id: productId,
      event_type: eventType,
      visitor_key: visitorKey,
      user_id: user?.id ?? null,
    });

    if (error) {
      // Table may not be migrated yet — fail soft so shopping UX is unaffected.
      console.warn("Product event insert skipped:", error.message);
      return NextResponse.json({ ok: false, skipped: true }, { status: 202 });
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Unexpected product event error:", error);
    return NextResponse.json({ error: "Unable to record event" }, { status: 500 });
  }
}

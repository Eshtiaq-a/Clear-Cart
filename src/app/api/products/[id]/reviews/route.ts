import { connection, NextResponse } from "next/server";
import { loadBuyerOrdersForImpact } from "@/lib/buyer-orders";
import { clientRateKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { isProductUuid } from "@/lib/product-id";
import { normalizeRating, reviewAverage, sanitizeReviewBody } from "@/lib/reviews";
import { isMissingSchema } from "@/lib/schema-availability";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ReviewRow = {
  id: string;
  order_item_id: string;
  product_id: string;
  seller_id: string | null;
  reviewer_id: string;
  rating: number;
  body: string;
  created_at: string;
};

function publicReview(row: ReviewRow, viewerId: string | null) {
  return {
    id: row.id,
    rating: row.rating,
    body: row.body,
    createdAt: row.created_at,
    mine: viewerId !== null && row.reviewer_id === viewerId,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) {
    return NextResponse.json({ available: false, reviews: [], average: null, count: 0, eligible: [] });
  }
  try {
    await connection();
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from("product_reviews")
      .select("id, order_item_id, product_id, seller_id, reviewer_id, rating, body, created_at")
      .eq("product_id", id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) {
      if (!isMissingSchema(error)) console.warn("Reviews read skipped:", error.message);
      return NextResponse.json({ available: false, reviews: [], average: null, count: 0, eligible: [] });
    }
    const reviews = ((data || []) as ReviewRow[]).map((row) => publicReview(row, user?.id ?? null));
    const summary = reviewAverage(reviews.map((review) => review.rating));
    const reviewedItems = new Set(((data || []) as ReviewRow[]).filter((row) => row.reviewer_id === user?.id).map((row) => row.order_item_id));
    const eligible: Array<{ orderItemId: string; orderId: string }> = [];
    if (user) {
      const orders = await loadBuyerOrdersForImpact(supabase, user.id);
      if (!orders.error) {
        for (const order of orders.orders) {
          if (order.status !== "delivered" && order.status !== "completed") continue;
          for (const item of order.order_items || []) {
            if (item.product_id !== id || reviewedItems.has(item.id)) continue;
            eligible.push({ orderItemId: item.id, orderId: order.id });
          }
        }
      }
    }
    return NextResponse.json({
      available: true,
      reviews,
      average: summary.average,
      count: summary.count,
      eligible,
    });
  } catch (error) {
    console.warn("Reviews read failed:", error);
    return NextResponse.json({ available: false, reviews: [], average: null, count: 0, eligible: [] });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  const limit = rateLimit(clientRateKey(request, "reviews"), 8, 10 * 60_000);
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  try {
    await connection();
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to review an item you received." }, { status: 401 });

    const body = await request.json().catch(() => null);
    const orderItemId = typeof body?.orderItemId === "string" ? body.orderItemId : "";
    const rating = normalizeRating(body?.rating);
    const text = sanitizeReviewBody(body?.body);
    if (!isProductUuid(orderItemId) || rating === null || !text.ok) {
      return NextResponse.json({ error: text.ok ? "Choose a rating from 1 to 5." : text.error }, { status: 400 });
    }

    const orders = await loadBuyerOrdersForImpact(supabase, user.id);
    const match = orders.orders.find((order) =>
      (order.status === "delivered" || order.status === "completed")
      && (order.order_items || []).some((item) => item.id === orderItemId && item.product_id === id),
    );
    if (!match) {
      return NextResponse.json({ error: "Only a delivered order for this product can be reviewed." }, { status: 403 });
    }
    const product = await supabase.from("products").select("seller_id").eq("id", id).maybeSingle();
    const { error } = await supabase.from("product_reviews").insert({
      order_item_id: orderItemId,
      order_id: match.id,
      product_id: id,
      seller_id: product.data?.seller_id ?? null,
      reviewer_id: user.id,
      rating,
      body: text.body,
    });
    if (error) {
      if (isMissingSchema(error)) return NextResponse.json({ available: false });
      if (error.code === "23505") return NextResponse.json({ error: "This order item already has a review." }, { status: 409 });
      console.warn("Review insert skipped:", error.message);
      return NextResponse.json({ error: "Unable to save that review." }, { status: 400 });
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.warn("Review insert failed:", error);
    return NextResponse.json({ available: false });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireApprovedSeller } from "@/lib/authz";
import { revalidateOrderAndCatalogCache } from "@/lib/cache-tags";
import { isProductUuid } from "@/lib/product-id";

export async function POST(request: NextRequest) {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const body = await request.json().catch(() => null);
    const productId = typeof body?.product_id === "string" ? body.product_id : "";
    const quantity = Number(body?.quantity);
    const ngo = typeof body?.partner_ngo === "string" && body.partner_ngo.trim()
      ? body.partner_ngo.trim().slice(0, 120)
      : "Verified Dhaka Community Kitchen";

    if (!isProductUuid(productId)) {
      return NextResponse.json({ error: "Valid product is required" }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: "Enter a donation quantity greater than 0" }, { status: 400 });
    }

    const { data, error } = await authz.supabase.rpc("pledge_surplus_to_ngo", {
      p_product_id: productId,
      p_quantity: quantity,
      p_partner_ngo: ngo,
    });

    if (error) {
      const missing = /function .* does not exist|pledge_surplus_to_ngo/i.test(error.message || "");
      return NextResponse.json(
        {
          error: missing
            ? "NGO pledges need migrations/017_gamification_leaderboard_and_ngo_rescue.sql applied in Supabase."
            : error.message || "Unable to record donation pledge",
        },
        { status: missing ? 503 : 400 },
      );
    }

    revalidateOrderAndCatalogCache();
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error("NGO pledge error:", error);
    return NextResponse.json({ error: "Unable to record donation pledge" }, { status: 500 });
  }
}

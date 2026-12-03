import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireApprovedSeller } from "@/lib/authz";
import { isOrderRlsRecursionError } from "@/lib/order-rls";
import {
  buildSmartRescueReport,
  type RescueProductInput,
} from "@/lib/smart-rescue";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

const SALES_WINDOW_DAYS = 30;

type ProductRow = {
  id: string;
  name: string | null;
  image_url: string | null;
  category?: string | null;
  stock: number | null;
  stock_unit?: string | null;
  original_price: number | null;
  discounted_price: number | null;
  expiry_date?: string | null;
  date_type?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
};

function asNumber(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

async function loadSalesUnitsByProduct(
  supabase: SupabaseClient,
  productIds: string[],
): Promise<{ ok: true; units: Map<string, number> } | { ok: false }> {
  const units = new Map<string, number>();
  if (productIds.length === 0) return { ok: true, units };

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - (SALES_WINDOW_DAYS - 1));
  const sinceIso = since.toISOString();

  let data = null as Array<{
    product_id?: string | null;
    quantity?: number | null;
    orders?: { created_at?: string; status?: string } | Array<{ created_at?: string; status?: string }> | null;
  }> | null;
  let error = null as { message?: string; code?: string } | null;

  const sessionSales = await supabase
    .from("order_items")
    .select(`
      product_id,
      quantity,
      orders (
        created_at,
        status
      )
    `)
    .in("product_id", productIds);
  data = sessionSales.data as typeof data;
  error = sessionSales.error;

  if (error && isOrderRlsRecursionError(error)) {
    try {
      const service = createSupabaseServiceClient();
      const privileged = await service
        .from("order_items")
        .select(`
          product_id,
          quantity,
          orders (
            created_at,
            status
          )
        `)
        .in("product_id", productIds);
      data = privileged.data as typeof data;
      error = privileged.error;
    } catch (serviceError) {
      console.error("Smart rescue service-role sales fallback unavailable:", serviceError);
    }
  }

  if (error) {
    console.error("Smart rescue sales lookup error:", error);
    return { ok: false };
  }

  for (const row of data ?? []) {
    const productId = typeof row.product_id === "string" ? row.product_id : "";
    if (!productId) continue;
    const order = Array.isArray(row.orders) ? row.orders[0] : row.orders;
    if (!order || typeof order !== "object") continue;
    const createdAt = "created_at" in order
      ? String((order as { created_at?: string }).created_at || "")
      : "";
    if (!createdAt || createdAt < sinceIso) continue;
    const quantity = asNumber(row.quantity);
    if (!(quantity > 0)) continue;
    units.set(productId, (units.get(productId) ?? 0) + quantity);
  }

  return { ok: true, units };
}

function toRescueInput(
  row: ProductRow,
  unitsSold: number | null,
): RescueProductInput {
  return {
    id: row.id,
    name: row.name?.trim() || "Untitled product",
    image_url: row.image_url,
    category: row.category ?? null,
    stock: asNumber(row.stock),
    stock_unit: row.stock_unit ?? "piece",
    original_price: asNumber(row.original_price),
    discounted_price: asNumber(row.discounted_price),
    expiry_date: row.expiry_date ?? null,
    date_type: row.date_type ?? null,
    demand_level: row.demand_level ?? null,
    price_floor: row.price_floor == null ? null : asNumber(row.price_floor),
    unitsSoldWindow: unitsSold,
    salesWindowDays: unitsSold == null ? null : SALES_WINDOW_DAYS,
    salesVelocity: unitsSold == null ? null : unitsSold / SALES_WINDOW_DAYS,
  };
}

export async function GET() {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const { supabase, user } = authz;

    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, image_url, category, stock, stock_unit, original_price, discounted_price, expiry_date, date_type, demand_level, price_floor, deleted_at",
      )
      .eq("seller_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    let rows: ProductRow[] = [];
    if (error) {
      console.error("Smart rescue products fetch error:", error);
      const fallback = await supabase
        .from("products")
        .select(
          "id, name, image_url, category, stock, original_price, discounted_price, expiry_date, demand_level, price_floor",
        )
        .eq("seller_id", user.id)
        .order("created_at", { ascending: false });
      if (fallback.error) {
        return NextResponse.json(
          { error: "Unable to load Smart Rescue inventory" },
          { status: 500 },
        );
      }
      rows = (fallback.data ?? []).map((row) => ({ ...row, stock_unit: "piece" }));
    } else {
      rows = (data ?? []) as ProductRow[];
    }

    const productIds = rows.map((row) => row.id);
    const salesLookup = await loadSalesUnitsByProduct(supabase, productIds);

    const inputs = rows.map((row) => {
      if (!salesLookup.ok) return toRescueInput(row, null);
      return toRescueInput(row, salesLookup.units.get(row.id) ?? 0);
    });

    const report = buildSmartRescueReport(inputs);
    return NextResponse.json({
      ...report,
      generatedAt: new Date().toISOString(),
      salesWindowDays: SALES_WINDOW_DAYS,
      salesDataAvailable: salesLookup.ok,
    });
  } catch (error) {
    console.error("Unexpected smart rescue error:", error);
    return NextResponse.json(
      { error: "Unable to run Smart Rescue Engine right now" },
      { status: 500 },
    );
  }
}

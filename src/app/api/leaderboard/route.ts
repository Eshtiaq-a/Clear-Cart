import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  buildLeaderboardFromOrders,
  type LeaderboardEntry,
  type RawLeaderboardOrder,
} from "@/lib/leaderboard";
import { RESCUE_TIERS } from "@/lib/rescue-rank";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const limit = Math.min(20, Math.max(1, Number(request.nextUrl.searchParams.get("limit")) || 8));

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const anon = createClient(url, anonKey);

    // 1. Try SQL Migration 017 RPC first (fastest, O(log N) indexed read).
    const rpc = await anon.rpc("get_community_rescue_leaderboard", { p_limit: limit });
    if (!rpc.error && Array.isArray(rpc.data) && rpc.data.length > 0) {
      const entries: LeaderboardEntry[] = (
        rpc.data as Array<{
          rank_position: number;
          alias: string;
          rescue_xp: number;
          rescue_tier: string;
          rescued_units: number;
          rescued_co2e_kg: number;
        }>
      ).map((row) => {
        const tier = RESCUE_TIERS.find((t) => t.id === row.rescue_tier) ?? RESCUE_TIERS[0]!;
        return {
          rankPosition: Number(row.rank_position) || 1,
          alias: String(row.alias || "Dhaka Rescuer"),
          xp: Number(row.rescue_xp) || 0,
          tierId: tier.id,
          tierTitle: tier.title,
          tierBadge: tier.badge,
          rescuedUnits: Number(row.rescued_units) || 0,
          co2eKg: Number(row.rescued_co2e_kg) || 0,
        };
      });

      return NextResponse.json(
        { entries, source: "sql-rpc" },
        { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
      );
    }

    // 2. Graceful fallback before Migration 017 is applied: aggregate completed orders via service role.
    let service;
    try {
      service = createSupabaseServiceClient();
    } catch {
      return NextResponse.json({ entries: [], source: "unavailable" });
    }

    const { data: orders, error: ordersError } = await service
      .from("orders")
      .select(`
        id,
        user_id,
        delivery_name,
        status,
        order_items (
          quantity,
          products (
            name,
            category,
            stock_unit
          )
        )
      `)
      .in("status", ["confirmed", "delivered"])
      .limit(400);

    if (ordersError) {
      const legacy = await service
        .from("orders")
        .select(`
          id,
          user_id,
          status,
          order_items (
            quantity,
            products (
              name,
              category
            )
          )
        `)
        .in("status", ["confirmed", "delivered"])
        .limit(400);

      const entries = buildLeaderboardFromOrders(
        (legacy.data ?? []) as RawLeaderboardOrder[],
        undefined,
        limit,
      );
      return NextResponse.json(
        { entries, source: "orders-fallback" },
        { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
      );
    }

    const entries = buildLeaderboardFromOrders(
      (orders ?? []) as RawLeaderboardOrder[],
      undefined,
      limit,
    );
    return NextResponse.json(
      { entries, source: "orders-fallback" },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch (error) {
    console.error("Leaderboard API error:", error);
    return NextResponse.json({ entries: [], source: "unavailable" });
  }
}

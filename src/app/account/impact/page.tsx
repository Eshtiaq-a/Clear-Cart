"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MarketplaceShell, StatCard } from "@/components/page-shell";
import {
  computeOrderImpact,
  IMPACT_ESTIMATE_CITATION,
  IMPACT_METHODOLOGY_SHORT,
  isCompletedOrderStatus,
  formatCo2eKg,
  formatImpactMoney,
  formatWasteKg,
  type ImpactSummary,
} from "@/lib/impact";

type OrderPayload = {
  id: string;
  status?: string | null;
  order_items?: Array<{
    quantity: number;
    price: number;
    original_price?: number | null;
    products?: {
      original_price?: number | null;
      category?: string | null;
      stock_unit?: string | null;
    } | Array<{
      original_price?: number | null;
      category?: string | null;
      stock_unit?: string | null;
    }> | null;
  }>;
};

export default function ImpactPage() {
  const [summary, setSummary] = useState<ImpactSummary | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadImpact() {
      try {
        const response = await fetch("/api/orders");
        if (response.status === 401) {
          if (active) {
            setError("Sign in to see impact from your orders.");
            setSummary(null);
          }
          return;
        }
        if (!response.ok) throw new Error("Unable to load orders");
        const orders = await response.json() as OrderPayload[];
        const completed = orders.filter((order) => isCompletedOrderStatus(order.status));
        const items = completed.flatMap((order) => {
          const rows = Array.isArray(order.order_items) ? order.order_items : [];
          return rows.map((item) => {
            const product = Array.isArray(item.products) ? item.products[0] : item.products;
            return {
              quantity: Number(item.quantity) || 0,
              price: Number(item.price) || 0,
              originalPrice: Number(
                item.original_price ?? product?.original_price ?? item.price ?? 0,
              ),
              category: product?.category ?? null,
              stockUnit: product?.stock_unit === "kg" ? "kg" as const : "piece" as const,
            };
          });
        });
        if (active) {
          setSummary(computeOrderImpact(items, completed.length));
          setError("");
        }
      } catch (caughtError) {
        console.error("Impact load error:", caughtError);
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to load impact",
          );
          setSummary(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadImpact();
    return () => {
      active = false;
    };
  }, []);

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <div className="page-intro">
          <p className="eyebrow">Your impact</p>
          <h1>Shopping that adds up.</h1>
          <p>
            Completed Clear Cart orders help keep useful products in use. Environmental figures
            below are estimates for food items only — not certified measurements.
          </p>
        </div>

        {isLoading ? (
          <div className="empty-state"><strong>Calculating your impact...</strong></div>
        ) : error ? (
          <div className="empty-state" role="alert">
            <strong>Impact unavailable</strong>
            <span>{error}</span>
            <Link className="button button-primary" href="/login">Sign in</Link>
          </div>
        ) : !summary || summary.orderCount === 0 ? (
          <div className="empty-state">
            <strong>No completed orders yet</strong>
            <span>
              Confirmed or delivered orders will appear here. Pending and cancelled orders are
              not counted.
            </span>
            <Link className="button button-primary" href="/search">Browse products</Link>
          </div>
        ) : (
          <>
            <div className="stats-grid">
              <StatCard
                label="Units from completed orders"
                value={String(summary.itemsRescued)}
                note={`Across ${summary.orderCount} completed order${summary.orderCount === 1 ? "" : "s"}`}
              />
              <StatCard
                label="Estimated food waste diverted"
                value={formatWasteKg(summary.wasteKg)}
                note="Groceries & Food estimates only"
              />
              <StatCard
                label="Estimated food-waste CO₂e"
                value={formatCo2eKg(summary.co2eKg)}
                note={IMPACT_ESTIMATE_CITATION}
              />
              <StatCard
                label="Money saved"
                value={formatImpactMoney(summary.moneySaved)}
                note="Compared with original prices on completed orders"
              />
            </div>
            <div className="impact-note">
              <span>♧</span>
              <div>
                <h2>How we estimate impact</h2>
                <p>{IMPACT_METHODOLOGY_SHORT}</p>
              </div>
            </div>
          </>
        )}
      </section>
    </MarketplaceShell>
  );
}

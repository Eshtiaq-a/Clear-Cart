"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MarketplaceShell, StatCard } from "@/components/page-shell";
import {
  computeOrderImpact,
  FAO_CO2_CITATION,
  formatCo2eKg,
  formatImpactMoney,
  formatWasteKg,
  type ImpactSummary,
} from "@/lib/impact";

type OrderPayload = {
  id: string;
  order_items?: Array<{
    quantity: number;
    price: number;
    original_price?: number | null;
    products?: {
      original_price?: number | null;
      category?: string | null;
    } | Array<{
      original_price?: number | null;
      category?: string | null;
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
        const items = orders.flatMap((order) => {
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
            };
          });
        });
        if (active) {
          setSummary(computeOrderImpact(items, orders.length));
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
          <p>Every Clear Cart order helps useful products stay in use.</p>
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
            <strong>No orders yet</strong>
            <span>Place an order to start tracking waste avoided and money saved.</span>
            <Link className="button button-primary" href="/search">Browse products</Link>
          </div>
        ) : (
          <>
            <div className="stats-grid">
              <StatCard
                label="Food & goods rescued"
                value={String(summary.itemsRescued)}
                note={`Across ${summary.orderCount} order${summary.orderCount === 1 ? "" : "s"}`}
              />
              <StatCard
                label="Waste avoided"
                value={formatWasteKg(summary.wasteKg)}
                note="Estimated landfill diversion"
              />
              <StatCard
                label="Verified CO₂e avoided"
                value={formatCo2eKg(summary.co2eKg)}
                note={FAO_CO2_CITATION}
              />
              <StatCard
                label="Money saved"
                value={formatImpactMoney(summary.moneySaved)}
                note="Compared with original prices"
              />
            </div>
            <div className="impact-note">
              <span>♧</span>
              <div>
                <h2>Keep making thoughtful choices</h2>
                <p>
                  Food-waste CO₂e uses the FAO benchmark (1 kg avoided ≈ 2.5 kg CO₂e),
                  so your impact numbers stay scientifically defensible on every receipt.
                </p>
              </div>
            </div>
          </>
        )}
      </section>
    </MarketplaceShell>
  );
}

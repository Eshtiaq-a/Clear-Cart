"use client";

import { useEffect, useMemo, useState } from "react";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";
import { estimateProductImpact, formatCo2eKg, formatWasteKg } from "@/lib/impact";
import { computeSuggestedPrice } from "@/lib/pricing";

function futureIsoDate(daysFromToday: number, baseIsoDate: string): string {
  const [y, m, d] = baseIsoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 12) - 1, (d || 15) + daysFromToday));
  return dt.toISOString().slice(0, 10);
}

export function PricingDecaySimulator() {
  const [baseIsoDate, setBaseIsoDate] = useState("2026-12-15");
  const [daysLeft, setDaysLeft] = useState(5);
  const [dateType, setDateType] = useState<"best_before" | "use_by">("best_before");
  const [originalPrice, setOriginalPrice] = useState(500);
  const [priceFloor, setPriceFloor] = useState(200);
  const [stock, setStock] = useState(24);
  const [demand, setDemand] = useState<"low" | "medium" | "high">("low");

  useEffect(() => {
    const id = window.setTimeout(() => {
      setBaseIsoDate(new Date().toISOString().slice(0, 10));
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const expiryDate = useMemo(
    () => futureIsoDate(daysLeft, baseIsoDate),
    [daysLeft, baseIsoDate],
  );

  const result = useMemo(
    () =>
      computeSuggestedPrice({
        name: "Artisan Greek Yogurt 500g",
        category: "Groceries & Food",
        original_price: originalPrice,
        expiry_date: expiryDate,
        date_type: dateType,
        demand_level: demand,
        stock,
        price_floor: priceFloor,
      }),
    [originalPrice, expiryDate, dateType, demand, stock, priceFloor],
  );

  const transparency = useMemo(
    () =>
      assessExpiryTransparency({
        name: "Artisan Greek Yogurt 500g",
        category: "Groceries & Food",
        expiry_date: expiryDate,
        date_type: dateType,
      }),
    [expiryDate, dateType],
  );

  const impact = useMemo(
    () =>
      estimateProductImpact({
        quantity: stock,
        category: "Groceries & Food",
        stockUnit: "piece",
        productName: "Artisan Greek Yogurt 500g",
      }),
    [stock],
  );

  const savingsPerUnit = result.blocked
    ? 0
    : Math.max(0, originalPrice - result.suggestedPrice);

  return (
    <section className="sim-card" aria-label="Interactive AI Dynamic Pricing & Safety Simulator">
      <div className="sim-header">
        <div>
          <p className="eyebrow">Live AI Engine Demo</p>
          <h2>Expiry-Decay Pricing & Food Safety Simulator</h2>
          <p>
            Drag the shelf-life slider to watch Clear Cart&apos;s deterministic pricing curve adapt
            in real time — and see the <strong>Bangladesh Food Safety Act 2013 (§29)</strong>{" "}
            hard-block engage automatically when a item enters the unsafe window.
          </p>
        </div>
        <span className={`sim-urgency-badge tone-${result.urgencyLevel}`}>
          {result.blocked ? "BLOCKED (UNSELLABLE)" : `${result.urgencyLevel.toUpperCase()} URGENCY · RISK ${result.riskScore}/100`}
        </span>
      </div>

      <div className="sim-grid">
        <div className="sim-controls">
          <label className="sim-slider-label">
            <span>
              Days until printed date:{" "}
              <strong>
                {daysLeft < 0
                  ? `${Math.abs(daysLeft)} day(s) past date`
                  : daysLeft === 0
                    ? "Expires today (0 days)"
                    : `${daysLeft} day(s) left`}
              </strong>
            </span>
            <input
              type="range"
              min={-2}
              max={14}
              value={daysLeft}
              onChange={(e) => setDaysLeft(Number(e.target.value))}
            />
            <div className="sim-scale">
              <span>-2d (Expired)</span>
              <span>+2d (COD Cutoff)</span>
              <span>+7d</span>
              <span>+14d</span>
            </div>
          </label>

          <div className="sim-row-2">
            <label>
              Label Date Type
              <select
                value={dateType}
                onChange={(e) => setDateType(e.target.value as "best_before" | "use_by")}
              >
                <option value="best_before">Best Before (Quality)</option>
                <option value="use_by">Use By (Safety Critical)</option>
              </select>
            </label>
            <label>
              Demand Velocity
              <select
                value={demand}
                onChange={(e) => setDemand(e.target.value as "low" | "medium" | "high")}
              >
                <option value="low">Low Demand (+15%)</option>
                <option value="medium">Medium Demand (0%)</option>
                <option value="high">High Demand (-5%)</option>
              </select>
            </label>
          </div>

          <div className="sim-row-3">
            <label>
              Original Price (৳)
              <input
                type="number"
                min={50}
                max={10000}
                value={originalPrice}
                onChange={(e) => setOriginalPrice(Math.max(50, Number(e.target.value) || 50))}
              />
            </label>
            <label>
              Seller Floor (৳)
              <input
                type="number"
                min={0}
                max={originalPrice}
                value={priceFloor}
                onChange={(e) => setPriceFloor(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label>
              Stock (Units)
              <input
                type="number"
                min={1}
                max={200}
                value={stock}
                onChange={(e) => setStock(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
          </div>
        </div>

        <div className={result.blocked ? "sim-output sim-blocked" : "sim-output"}>
          {result.blocked ? (
            <>
              <div className="sim-price-hero">
                <span className="sim-blocked-pill">⛔ SALE BLOCKED BY POLICY</span>
                <strong>৳0 (Not Purchasable)</strong>
              </div>
              <p className="sim-block-reason">{result.blockedReason}</p>
              <p className="sim-policy-note">
                Gate Status: <code>{transparency.status}</code> · Even if an LLM suggests a
                discount, Clear Cart&apos;s deterministic guard prevents listing or checkout of
                unsafe food.
              </p>
            </>
          ) : (
            <>
              <div className="sim-price-hero">
                <span>Suggested Clearance Price</span>
                <strong>
                  ৳{result.suggestedPrice.toLocaleString("en-BD")}
                  <small> ({result.discountPercent}% off · Save ৳{savingsPerUnit}/unit)</small>
                </strong>
              </div>
              <ul className="sim-reasons">
                {result.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <div className="sim-impact-strip">
                <span>
                  🌿 Batch Rescue Potential: <b>{formatWasteKg(impact.wasteKg)}</b> food ·{" "}
                  <b>{formatCo2eKg(impact.co2eKg)}</b> est.
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

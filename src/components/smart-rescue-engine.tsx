"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchInstantJson, readInstantCache, writeInstantCache } from "@/lib/instant-cache";
import { resolveProductImageUrl } from "@/lib/product-image";
import {
  rescueRiskLabel,
  validateRescueDiscountApply,
  type RescueOverview,
  type RescueRecommendation,
  type RescueRiskLevel,
} from "@/lib/smart-rescue";

type RescueApiResponse = {
  overview: RescueOverview;
  recommendations: RescueRecommendation[];
  methodology: string;
  generatedAt?: string;
  salesWindowDays?: number;
  salesDataAvailable?: boolean;
  error?: string;
};

const IGNORE_STORAGE_KEY = "clearcart.smart-rescue.ignored";

function readIgnoredIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(IGNORE_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Record<string, number>;
    return new Set(Object.keys(parsed));
  } catch {
    return new Set();
  }
}

function writeIgnoredIds(ids: Set<string>) {
  const payload: Record<string, number> = {};
  const now = Date.now();
  for (const id of ids) payload[id] = now;
  window.localStorage.setItem(IGNORE_STORAGE_KEY, JSON.stringify(payload));
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value);
}

function toneForRisk(level: RescueRiskLevel): string {
  return `tone-${level === "insufficient_data" ? "medium" : level}`;
}

export function SmartRescueEngine({
  onPriceApplied,
}: {
  onPriceApplied?: () => void;
}) {
  const initialReport = readInstantCache<RescueApiResponse>("/api/seller/rescue");
  const [loading, setLoading] = useState(() => initialReport === null);
  const [error, setError] = useState("");
  const [report, setReport] = useState<RescueApiResponse | null>(() => initialReport);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialReport?.recommendations?.[0]?.productId ?? null,
  );
  const [ignoredIds, setIgnoredIds] = useState<Set<string>>(() => readIgnoredIds());
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [filter, setFilter] = useState<"attention" | "all">("attention");

  const loadRescue = useCallback(async (silent = false) => {
    await Promise.resolve();
    if (!silent) {
      setLoading(true);
    }
    setError("");
    try {
      const body = await fetchInstantJson<RescueApiResponse>("/api/seller/rescue", {
        force: silent,
      });
      writeInstantCache("/api/seller/rescue", body);
      setReport(body);
      const firstAttention = body?.recommendations?.find((item) =>
        item.riskLevel === "critical"
        || item.riskLevel === "high"
        || item.riskLevel === "medium"
        || item.riskLevel === "insufficient_data"
        || item.eligibility === "eligible"
        || item.eligibility === "expired"
      );
      setSelectedId((current) => current ?? firstAttention?.productId ?? body?.recommendations?.[0]?.productId ?? null);
    } catch (caughtError) {
      console.error("Smart Rescue load error:", caughtError);
      if (!silent) setReport(null);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to load Smart Rescue Engine");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadRescue(initialReport !== null);
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [initialReport, loadRescue]);

  const visibleRecommendations = useMemo(() => {
    const rows = report?.recommendations ?? [];
    const filtered = rows.filter((item) => !ignoredIds.has(item.productId));
    if (filter === "all") return filtered;
    return filtered.filter((item) =>
      item.riskLevel === "critical"
      || item.riskLevel === "high"
      || item.riskLevel === "medium"
      || item.riskLevel === "insufficient_data"
      || item.eligibility === "eligible"
      || item.eligibility === "expired"
    );
  }, [report, ignoredIds, filter]);

  const selected = useMemo(
    () => visibleRecommendations.find((item) => item.productId === selectedId)
      ?? visibleRecommendations[0]
      ?? null,
    [visibleRecommendations, selectedId],
  );

  function ignoreRecommendation(productId: string) {
    setIgnoredIds((current) => {
      const next = new Set(current);
      next.add(productId);
      writeIgnoredIds(next);
      return next;
    });
    setActionMessage("Recommendation ignored on this device. Product price was not changed.");
    setSelectedId((current) => (current === productId ? null : current));
  }

  async function pledgeToNgo(item: RescueRecommendation) {
    const raw = window.prompt(
      `Donate how many units of “${item.productName}” to a verified community kitchen? (${item.stockLabel} available)`,
      "1",
    );
    if (!raw) return;
    const quantity = Number(raw);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setActionMessage("Enter a valid donation quantity.");
      return;
    }
    setApplyingId(item.productId);
    setActionMessage("");
    try {
      const response = await fetch("/api/seller/ngo-pledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: item.productId, quantity }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to record pledge");
      setActionMessage(`Donation pledged. Receipt ${body?.receipt_code}. Stock updated.`);
      await loadRescue(true);
      onPriceApplied?.();
    } catch (caughtError) {
      setActionMessage(caughtError instanceof Error ? caughtError.message : "Unable to record pledge");
    } finally {
      setApplyingId(null);
    }
  }

  async function applyRecommendation(item: RescueRecommendation) {
    const validation = validateRescueDiscountApply({
      originalPrice: item.originalPrice,
      currentPrice: item.currentPrice,
      suggestedPrice: item.suggestedPrice,
      priceFloor: item.priceFloor,
    });
    if (!validation.ok) {
      setActionMessage(validation.error);
      return;
    }

    const confirmed = window.confirm(
      `Apply recommended selling price ৳${validation.nextPrice} to “${item.productName}”?\n\nCurrent price: ৳${item.currentPrice}\nOriginal price: ৳${item.originalPrice}${item.priceFloor > 0 ? `\nPrice floor: ৳${item.priceFloor}` : ""}\n\nThis updates your live listing through the existing seller product workflow.`,
    );
    if (!confirmed) return;

    setApplyingId(item.productId);
    setActionMessage("");
    try {
      const response = await fetch(`/api/seller/products/${item.productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discounted_price: validation.nextPrice }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to update product price");
      }
      setActionMessage(`Updated “${item.productName}” to ৳${validation.nextPrice}.`);
      await loadRescue(true);
      onPriceApplied?.();
    } catch (caughtError) {
      console.error("Smart Rescue apply error:", caughtError);
      setActionMessage(
        caughtError instanceof Error ? caughtError.message : "Unable to apply recommendation",
      );
    } finally {
      setApplyingId(null);
    }
  }

  const overview = report?.overview;

  return (
    <section className="smart-rescue" id="smart-rescue" aria-labelledby="smart-rescue-title">
      <div className="smart-rescue-head">
        <div>
          <p className="eyebrow">Smart Rescue Engine</p>
          <h2 id="smart-rescue-title">Rescue at-risk inventory before it becomes waste</h2>
          <p>
            Rule-based recommendations from your own stock, expiry dates, prices, and optional sales
            history. Nothing changes until you confirm.
          </p>
        </div>
        <button type="button" className="button button-secondary" onClick={() => void loadRescue(Boolean(report))} disabled={loading}>
          {loading && !report ? "Analyzing…" : "Re-analyze inventory"}
        </button>
      </div>

      {actionMessage && <p className="cart-confirmation seller-success" role="status">{actionMessage}</p>}
      {error && <p className="auth-error seller-error" role="alert">{error}</p>}

      {loading && !report ? (
        <div className="smart-rescue-skeleton" aria-busy="true" aria-label="Loading Smart Rescue Engine">
          <div className="smart-rescue-skeleton-card" />
          <div className="smart-rescue-skeleton-card" />
          <div className="smart-rescue-skeleton-card" />
          <div className="smart-rescue-skeleton-card" />
        </div>
      ) : overview ? (
        <div className="smart-rescue-overview" aria-label="Rescue overview">
          <div className="smart-rescue-stat">
            <span>Needs attention</span>
            <strong>{overview.productsRequiringAttention}</strong>
          </div>
          <div className="smart-rescue-stat tone-critical">
            <span>Critical</span>
            <strong>{overview.criticalCount}</strong>
          </div>
          <div className="smart-rescue-stat tone-high">
            <span>High risk</span>
            <strong>{overview.highCount}</strong>
          </div>
          <div className="smart-rescue-stat tone-medium">
            <span>Insufficient expiry data</span>
            <strong>{overview.insufficientDataCount}</strong>
          </div>
          <div className="smart-rescue-stat">
            <span>Inventory value at risk</span>
            <strong>{formatMoney(overview.inventoryValueAtRisk)}</strong>
            <small>Critical + high + medium stock value at current price</small>
          </div>
        </div>
      ) : null}

      {!loading && report && report.recommendations.length === 0 && (
        <div className="empty-state smart-rescue-empty">
          <strong>No inventory to analyze</strong>
          <span>Add a product with stock and a best-before date to see rescue recommendations.</span>
        </div>
      )}

      {report && report.recommendations.length > 0 && (
        <div className="smart-rescue-layout">
          <div className="smart-rescue-list-panel">
            <div className="smart-rescue-filters" role="tablist" aria-label="Rescue list filter">
              <button
                type="button"
                role="tab"
                aria-selected={filter === "attention"}
                className={filter === "attention" ? "active" : ""}
                onClick={() => setFilter("attention")}
              >
                Needs attention
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === "all"}
                className={filter === "all" ? "active" : ""}
                onClick={() => setFilter("all")}
              >
                All products
              </button>
            </div>

            {visibleRecommendations.length === 0 ? (
              <div className="empty-state smart-rescue-empty">
                <strong>Nothing in this view</strong>
                <span>
                  {ignoredIds.size > 0
                    ? "Ignored recommendations are hidden on this device. Switch to All products or clear browser storage to review them again."
                    : "No products currently need rescue attention."}
                </span>
              </div>
            ) : (
              <ul className="smart-rescue-list">
                {visibleRecommendations.map((item) => {
                  const image = resolveProductImageUrl(item.imageUrl);
                  const active = selected?.productId === item.productId;
                  return (
                    <li key={item.productId}>
                      <button
                        type="button"
                        className={`smart-rescue-row ${active ? "active" : ""} ${toneForRisk(item.riskLevel)}`}
                        onClick={() => setSelectedId(item.productId)}
                      >
                        <span className="smart-rescue-thumb" aria-hidden="true">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={image} alt="" />
                        </span>
                        <span className="smart-rescue-row-copy">
                          <strong>{item.productName}</strong>
                          <span>
                            {item.stockLabel}
                            {" · "}
                            {formatMoney(item.currentPrice)}
                            {" · "}
                            {item.remainingShelfLifeLabel}
                          </span>
                          <span className="smart-rescue-row-action">{item.recommendedAction}</span>
                        </span>
                        <span className={`seller-risk-badge ${toneForRisk(item.riskLevel)}`}>
                          {rescueRiskLabel(item.riskLevel)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <aside className="smart-rescue-detail" aria-live="polite">
            {!selected ? (
              <div className="empty-state">
                <strong>Select a product</strong>
                <span>Choose a product to review why it was flagged and any discount suggestion.</span>
              </div>
            ) : (
              <>
                <div className="smart-rescue-detail-hero">
                  <span className="smart-rescue-thumb large" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={resolveProductImageUrl(selected.imageUrl)} alt="" />
                  </span>
                  <div>
                    <p className="eyebrow">Recommendation details</p>
                    <h3>{selected.productName}</h3>
                    <span className={`seller-risk-badge ${toneForRisk(selected.riskLevel)}`}>
                      {rescueRiskLabel(selected.riskLevel)}
                    </span>
                  </div>
                </div>

                <p className="smart-rescue-explanation">{selected.explanation}</p>

                <dl className="smart-rescue-facts">
                  <div>
                    <dt>Available quantity</dt>
                    <dd>{selected.stockLabel}</dd>
                  </div>
                  <div>
                    <dt>Original price</dt>
                    <dd>{formatMoney(selected.originalPrice)}</dd>
                  </div>
                  <div>
                    <dt>Current selling price</dt>
                    <dd>{formatMoney(selected.currentPrice)} ({selected.currentDiscountPercent}% off)</dd>
                  </div>
                  <div>
                    <dt>Expiry / best-before</dt>
                    <dd>{selected.expiryDate || "Not set"}</dd>
                  </div>
                  <div>
                    <dt>Remaining shelf life</dt>
                    <dd>{selected.remainingShelfLifeLabel}</dd>
                  </div>
                  <div>
                    <dt>Suggested discount</dt>
                    <dd>
                      {selected.canApplyDiscount
                        ? `${selected.suggestedDiscountPercent}% off original → ${formatMoney(selected.suggestedPrice)}`
                        : "No further discount proposed"}
                    </dd>
                  </div>
                  <div>
                    <dt>Customer savings if applied</dt>
                    <dd>
                      {selected.canApplyDiscount
                        ? `${formatMoney(selected.customerSavingsPerUnit)} per unit vs current price`
                        : "—"}
                    </dd>
                  </div>
                </dl>

                <div className="smart-rescue-datapoints">
                  <strong>Data used</strong>
                  <ul>
                    {selected.dataPoints.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  {selected.pricingReasons.length > 0 && (
                    <>
                      <strong>Pricing rule notes</strong>
                      <ul>
                        {selected.pricingReasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>

                <div className="smart-rescue-actions">
                  {selected.canApplyDiscount && (
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={applyingId === selected.productId}
                      onClick={() => void applyRecommendation(selected)}
                    >
                      {applyingId === selected.productId ? "Applying…" : "Review & apply discount"}
                    </button>
                  )}
                  <a className="button button-secondary" href={`/product/${selected.productId}`}>
                    View product details
                  </a>
                  {(selected.riskLevel === "critical" || selected.riskLevel === "high") && (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={applyingId === selected.productId}
                      onClick={() => void pledgeToNgo(selected)}
                    >
                      Donate to NGO kitchen
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => ignoreRecommendation(selected.productId)}
                  >
                    Ignore recommendation
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {report?.methodology && (
        <p className="smart-rescue-footnote">
          {report.methodology}
          {report.salesDataAvailable === false
            ? " Sales history could not be loaded for this session, so velocity was omitted."
            : report.salesWindowDays
              ? ` Sales window used when available: last ${report.salesWindowDays} days.`
              : ""}
        </p>
      )}
    </section>
  );
}

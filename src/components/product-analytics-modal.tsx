"use client";

import { useEffect, useState } from "react";
import type { ProductAnalyticsRange, ProductAnalyticsResult } from "@/lib/product-analytics";
import { emptyProductAnalytics } from "@/lib/product-analytics";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function ProductAnalyticsModal({
  productId,
  productName,
  onClose,
}: {
  productId: string;
  productName: string;
  onClose: () => void;
}) {
  const [rangeDays, setRangeDays] = useState<ProductAnalyticsRange>(30);
  const [analytics, setAnalytics] = useState<ProductAnalyticsResult>(() =>
    emptyProductAnalytics({
      id: productId,
      name: productName,
      category: "",
      image_url: "",
    }),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/seller/products/${productId}/analytics?days=${rangeDays}`);
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(body?.error || "Unable to load product analytics");
        }
        if (!cancelled) setAnalytics(body as ProductAnalyticsResult);
      } catch (caughtError) {
        if (!cancelled) {
          setError(caughtError instanceof Error ? caughtError.message : "Unable to load product analytics");
          setAnalytics(emptyProductAnalytics({
            id: productId,
            name: productName,
            category: "",
            image_url: "",
          }, rangeDays));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [productId, productName, rangeDays]);

  return (
    <div className="product-analytics-overlay" role="presentation" onClick={onClose}>
      <div
        className="product-analytics-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-analytics-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="product-analytics-modal-head">
          <div>
            <p className="eyebrow">Product analytics</p>
            <h2 id="product-analytics-title">{analytics.product.name || productName}</h2>
            {analytics.product.category && <p>{analytics.product.category}</p>}
          </div>
          <button type="button" className="product-analytics-close" onClick={onClose} aria-label="Close analytics">
            Close
          </button>
        </div>

        <div className="seller-analytics-ranges" role="group" aria-label="Analytics range">
          {([7, 30, 90] as ProductAnalyticsRange[]).map((days) => (
            <button
              key={days}
              type="button"
              className={rangeDays === days ? "is-active" : ""}
              onClick={() => setRangeDays(days)}
              aria-pressed={rangeDays === days}
            >
              {days}d
            </button>
          ))}
        </div>

        {(error || analytics.hint) && (
          <p className="seller-analytics-hint" role="status">
            {error || analytics.hint}
          </p>
        )}

        <div className="product-analytics-grid" aria-live="polite">
          <div>
            <span>People visited</span>
            <strong>{isLoading ? "…" : analytics.unique_visitors}</strong>
            <small>{isLoading ? "" : `${analytics.visits} total views`}</small>
          </div>
          <div>
            <span>Added to cart</span>
            <strong>{isLoading ? "…" : analytics.unique_cart_adds}</strong>
            <small>{isLoading ? "" : `${analytics.cart_adds} cart adds`}</small>
          </div>
          <div>
            <span>Total sold</span>
            <strong>{isLoading ? "…" : analytics.units_sold}</strong>
            <small>{isLoading ? "" : `${analytics.orders} orders`}</small>
          </div>
          <div>
            <span>Revenue</span>
            <strong>{isLoading ? "…" : formatCurrency(analytics.revenue)}</strong>
            <small>Last {rangeDays} days</small>
          </div>
        </div>
      </div>
    </div>
  );
}

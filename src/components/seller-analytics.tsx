"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchInstantJson, readInstantCache } from "@/lib/instant-cache";
import type {
  SellerAnalyticsRange,
  SellerAnalyticsResult,
} from "@/lib/seller-analytics";
import { emptySellerAnalytics } from "@/lib/seller-analytics";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatShortDate(dateKey: string) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  return date.toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function SalesChart({ series }: { series: SellerAnalyticsResult["series"] }) {
  const width = 640;
  const height = 220;
  const padX = 16;
  const padY = 18;
  const maxRevenue = Math.max(...series.map((point) => point.revenue), 1);
  const points = series.map((point, index) => {
    const x = series.length === 1
      ? width / 2
      : padX + (index * (width - padX * 2)) / (series.length - 1);
    const y = height - padY - ((point.revenue / maxRevenue) * (height - padY * 2));
    return { x, y, ...point };
  });

  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");
  const areaPath = points.length
    ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${height - padY} L${points[0].x.toFixed(1)},${height - padY} Z`
    : "";

  const labelEvery = Math.max(1, Math.ceil(series.length / 6));

  return (
    <svg
      className="seller-analytics-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Sales revenue over time"
    >
      <defs>
        <linearGradient id="sellerSalesFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0e5c4e" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0e5c4e" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = height - padY - ratio * (height - padY * 2);
        return (
          <line
            key={ratio}
            x1={padX}
            x2={width - padX}
            y1={y}
            y2={y}
            className="seller-analytics-grid"
          />
        );
      })}
      {areaPath && <path d={areaPath} fill="url(#sellerSalesFill)" />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="#0e5c4e"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {points.map((point, index) => (
        index % labelEvery === 0 || index === points.length - 1 ? (
          <g key={point.date}>
            <circle cx={point.x} cy={point.y} r="3.5" fill="#0e5c4e" />
            <text
              x={point.x}
              y={height - 2}
              textAnchor="middle"
              className="seller-analytics-axis"
            >
              {formatShortDate(point.date)}
            </text>
          </g>
        ) : null
      ))}
    </svg>
  );
}

export function SellerAnalyticsPanel() {
  const [rangeDays, setRangeDays] = useState<SellerAnalyticsRange>(30);
  const initialAnalytics = readInstantCache<SellerAnalyticsResult>(
    "/api/seller/analytics?days=30",
  );
  const [analytics, setAnalytics] = useState<SellerAnalyticsResult>(
    () => initialAnalytics ?? emptySellerAnalytics(30),
  );
  const [isLoading, setIsLoading] = useState(() => initialAnalytics === null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const url = `/api/seller/analytics?days=${rangeDays}`;
      const cached = readInstantCache<SellerAnalyticsResult>(url);
      if (cached && !cancelled) {
        setAnalytics(cached);
        setIsLoading(false);
      }
      setError("");
      try {
        const body = await fetchInstantJson<SellerAnalyticsResult>(url);
        if (!cancelled) {
          setAnalytics(body);
        }
      } catch (caughtError) {
        if (!cancelled) {
          setError(caughtError instanceof Error ? caughtError.message : "Unable to load sales analytics");
          if (!cached) {
            setAnalytics(emptySellerAnalytics(rangeDays));
          }
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [rangeDays]);

  const peakDay = useMemo(() => {
    if (!analytics.series.length) return null;
    return analytics.series.reduce((best, point) => (
      point.revenue > best.revenue ? point : best
    ));
  }, [analytics.series]);

  const maxCategoryRevenue = Math.max(...analytics.by_category.map((item) => item.revenue), 1);

  return (
    <section className="seller-analytics" aria-label="Seller sales analytics">
      <div className="seller-analytics-head">
        <div>
          <p className="eyebrow">Sales analytics</p>
          <h2>Your sales at a glance</h2>
          <p>Revenue trend, top products, and category mix for the selected period.</p>
        </div>
        <div className="seller-analytics-ranges" role="group" aria-label="Analytics range">
          {([7, 30, 90] as SellerAnalyticsRange[]).map((days) => (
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
      </div>

      {(error || analytics.hint) && (
        <p className="seller-analytics-hint" role="status">
          {error || analytics.hint}
        </p>
      )}

      <div className="seller-analytics-kpis" aria-live="polite">
        <div>
          <span>Revenue</span>
          <strong>{isLoading ? "…" : formatCurrency(analytics.totals.revenue)}</strong>
        </div>
        <div>
          <span>Orders</span>
          <strong>{isLoading ? "…" : analytics.totals.orders}</strong>
        </div>
        <div>
          <span>Units sold</span>
          <strong>{isLoading ? "…" : analytics.totals.units}</strong>
        </div>
        <div>
          <span>Avg order</span>
          <strong>{isLoading ? "…" : formatCurrency(analytics.totals.avg_order_value)}</strong>
        </div>
      </div>

      <div className="seller-analytics-body">
        <div className="seller-analytics-chart-wrap">
          <div className="seller-analytics-chart-meta">
            <strong>Revenue trend</strong>
            {peakDay && peakDay.revenue > 0 ? (
              <span>Peak {formatShortDate(peakDay.date)} · {formatCurrency(peakDay.revenue)}</span>
            ) : (
              <span>Waiting for the first sale in this range</span>
            )}
          </div>
          <SalesChart series={analytics.series} />
        </div>

        <div className="seller-analytics-side">
          <div>
            <h3>Top products</h3>
            {analytics.top_products.length === 0 ? (
              <p className="seller-analytics-empty">No product sales yet.</p>
            ) : (
              <ul>
                {analytics.top_products.map((product) => (
                  <li key={product.product_id}>
                    <div>
                      <strong>{product.name}</strong>
                      <span>{product.units} units</span>
                    </div>
                    <b>{formatCurrency(product.revenue)}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3>By category</h3>
            {analytics.by_category.length === 0 ? (
              <p className="seller-analytics-empty">Category mix appears after sales.</p>
            ) : (
              <ul className="seller-analytics-categories">
                {analytics.by_category.map((item) => (
                  <li key={item.category}>
                    <div>
                      <strong>{item.category}</strong>
                      <span>{formatCurrency(item.revenue)}</span>
                    </div>
                    <span
                      className="seller-analytics-bar"
                      style={{ width: `${Math.max(8, (item.revenue / maxCategoryRevenue) * 100)}%` }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

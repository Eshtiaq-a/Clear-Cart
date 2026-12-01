"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Overview = {
  range: { key: string; label: string; from: string; to: string };
  metrics: {
    total_revenue: number;
    total_orders_in_range: number;
    pending_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    total_orders_all_time: number;
    total_customers: number;
    total_sellers: number;
    pending_applications: number;
    total_products: number;
    active_products: number;
    out_of_stock_products: number;
    low_stock_products: number;
    average_order_value: number;
    new_customers: number;
  };
  series: Array<{ date: string; revenue: number; orders: number }>;
  top_products: Array<{ product_id: string; name: string; units: number; revenue: number }>;
  top_sellers: Array<{ seller_id: string; name?: string; revenue: number; units: number; orders: number }>;
  recent_orders: Array<{ id: string; total: number; status: string; created_at: string; user_id: string }>;
  recent_applications: Array<{
    id: string;
    full_name: string;
    shop_name: string;
    email: string;
    status: string;
    created_at: string;
  }>;
  recent_activity: Array<{
    id: string;
    action: string;
    target_type: string;
    target_id: string | null;
    created_at: string;
  }>;
  warnings?: string[];
  hint?: string;
};

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function TrendChart({ series }: { series: Overview["series"] }) {
  const width = 720;
  const height = 220;
  const padX = 18;
  const padY = 18;
  const maxRevenue = Math.max(...series.map((point) => point.revenue), 1);
  const points = series.map((point, index) => {
    const x = series.length <= 1
      ? width / 2
      : padX + (index * (width - padX * 2)) / (series.length - 1);
    const y = height - padY - ((point.revenue / maxRevenue) * (height - padY * 2));
    return { x, y, ...point };
  });
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  const area = points.length
    ? `${line} L${points[points.length - 1].x},${height - padY} L${points[0].x},${height - padY} Z`
    : "";
  const labelEvery = Math.max(1, Math.ceil(series.length / 6));

  return (
    <svg className="admin-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue trend">
      <defs>
        <linearGradient id="adminRevenueFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0e5c4e" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0e5c4e" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {area && <path d={area} fill="url(#adminRevenueFill)" />}
      {line && <path d={line} fill="none" stroke="#0e5c4e" strokeWidth="3" strokeLinecap="round" />}
      {points.map((point, index) => (
        index % labelEvery === 0 || index === points.length - 1 ? (
          <text key={point.date} x={point.x} y={height - 2} textAnchor="middle" className="admin-chart-axis">
            {point.date.slice(5)}
          </text>
        ) : null
      ))}
    </svg>
  );
}

export default function AdminOverviewPage() {
  const [range, setRange] = useState("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ range });
        if (range === "custom") {
          if (customFrom) params.set("from", customFrom);
          if (customTo) params.set("to", customTo);
        }
        const response = await fetch(`/api/admin/overview?${params.toString()}`);
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || "Unable to load overview");
        if (active) setData(body as Overview);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load overview");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [range, customFrom, customTo]);

  const cards = useMemo(() => {
    if (!data) return [];
    const m = data.metrics;
    return [
      { label: "Revenue", value: formatMoney(m.total_revenue) },
      { label: "Orders (range)", value: String(m.total_orders_in_range) },
      { label: "Pending orders", value: String(m.pending_orders) },
      { label: "Completed orders", value: String(m.completed_orders) },
      { label: "Cancelled orders", value: String(m.cancelled_orders) },
      { label: "Avg order value", value: formatMoney(m.average_order_value) },
      { label: "Customers", value: String(m.total_customers) },
      { label: "New customers", value: String(m.new_customers) },
      { label: "Sellers", value: String(m.total_sellers) },
      { label: "Pending applications", value: String(m.pending_applications) },
      { label: "Active products", value: String(m.active_products) },
      { label: "Out of stock", value: String(m.out_of_stock_products) },
      { label: "Low stock", value: String(m.low_stock_products) },
      { label: "Listings", value: String(m.total_products) },
      { label: "Orders (all time)", value: String(m.total_orders_all_time) },
    ];
  }, [data]);

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Marketplace control center</h1>
          <p>Live revenue, orders, sellers, and catalog health from your database.</p>
        </div>
        <Link className="button button-secondary" href="/admin/applications">Review applications</Link>
      </header>

      <div className="admin-toolbar admin-range-toolbar">
        {([
          ["today", "Today"],
          ["7d", "7d"],
          ["30d", "30d"],
          ["90d", "90d"],
          ["year", "Year"],
          ["custom", "Custom"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={range === key ? "is-active" : ""}
            onClick={() => setRange(key)}
          >
            {label}
          </button>
        ))}
        {range === "custom" && (
          <>
            <input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
            <input type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
          </>
        )}
      </div>

      {loading && <div className="admin-empty">Loading marketplace metrics…</div>}
      {error && <div className="admin-empty" role="alert">{error}</div>}
      {data?.hint && <p className="admin-hint">{data.hint}</p>}

      {data && !loading && (
        <>
          <p className="admin-muted">{data.range.label}</p>
          <div className="admin-metric-grid admin-metric-grid-dense">
            {cards.map((card) => (
              <article key={card.label} className="admin-metric-card">
                <span>{card.label}</span>
                <strong>{card.value}</strong>
              </article>
            ))}
          </div>

          <div className="admin-panel" style={{ marginBottom: 16 }}>
            <h2>Revenue trend</h2>
            <TrendChart series={data.series} />
          </div>

          <div className="admin-split">
            <section className="admin-panel">
              <h2>Top products</h2>
              {data.top_products.length === 0 ? (
                <p className="admin-muted">No sales in this range.</p>
              ) : (
                <ul className="admin-list">
                  {data.top_products.map((item) => (
                    <li key={item.product_id}>
                      <div>
                        <strong>{item.name}</strong>
                        <span>{item.units} units</span>
                      </div>
                      <span>{formatMoney(item.revenue)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="admin-panel">
              <h2>Top sellers</h2>
              {data.top_sellers.length === 0 ? (
                <p className="admin-muted">No seller sales in this range.</p>
              ) : (
                <ul className="admin-list">
                  {data.top_sellers.map((item) => (
                    <li key={item.seller_id}>
                      <div>
                        <strong>{item.name || `${item.seller_id.slice(0, 8)}…`}</strong>
                        <span>{item.orders} orders · {item.units} units</span>
                      </div>
                      <span>{formatMoney(item.revenue)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="admin-split" style={{ marginTop: 16 }}>
            <section className="admin-panel">
              <h2>Recent orders</h2>
              {data.recent_orders.length === 0 ? (
                <p className="admin-muted">No orders in this range.</p>
              ) : (
                <ul className="admin-list">
                  {data.recent_orders.map((order) => (
                    <li key={order.id}>
                      <div>
                        <strong>{order.id.slice(0, 8)}…</strong>
                        <span>{order.status} · {new Date(order.created_at).toLocaleString()}</span>
                      </div>
                      <span>{formatMoney(Number(order.total))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="admin-panel">
              <h2>Recent applications</h2>
              {data.recent_applications.length === 0 ? (
                <p className="admin-muted">No applications yet.</p>
              ) : (
                <ul className="admin-list">
                  {data.recent_applications.map((app) => (
                    <li key={app.id}>
                      <div>
                        <strong>{app.shop_name}</strong>
                        <span>{app.full_name} · {app.email}</span>
                      </div>
                      <span className={`admin-status status-${app.status}`}>{app.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="admin-panel" style={{ marginTop: 16 }}>
            <h2>Recent platform activity</h2>
            {data.recent_activity.length === 0 ? (
              <p className="admin-muted">No audited actions yet.</p>
            ) : (
              <ul className="admin-list">
                {data.recent_activity.map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>{item.action.replaceAll("_", " ")}</strong>
                      <span>{item.target_type}{item.target_id ? ` · ${item.target_id.slice(0, 8)}` : ""}</span>
                    </div>
                    <span className="admin-muted">{new Date(item.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}

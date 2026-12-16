"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { fetchInstantJson, readInstantCache } from "@/lib/instant-cache";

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

function DualTrendChart({ series }: { series: Overview["series"] }) {
  const width = 760;
  const height = 240;
  const padX = 28;
  const padY = 24;
  const maxRevenue = Math.max(...series.map((point) => point.revenue), 1);
  const maxOrders = Math.max(...series.map((point) => point.orders), 1);
  const points = series.map((point, index) => {
    const x = series.length <= 1
      ? width / 2
      : padX + (index * (width - padX * 2)) / (series.length - 1);
    const revenueY = height - padY - ((point.revenue / maxRevenue) * (height - padY * 2));
    const ordersY = height - padY - ((point.orders / maxOrders) * (height - padY * 2));
    return { x, revenueY, ordersY, ...point };
  });
  const revenueLine = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.revenueY}`).join(" ");
  const ordersLine = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.ordersY}`).join(" ");
  const area = points.length
    ? `${revenueLine} L${points[points.length - 1].x},${height - padY} L${points[0].x},${height - padY} Z`
    : "";
  const labelEvery = Math.max(1, Math.ceil(series.length / 6));

  return (
    <div className="admin-chart-block">
      <svg className="admin-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue and orders trend">
        <defs>
          <linearGradient id="adminRevenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0e5c4e" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0e5c4e" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {area && <path d={area} fill="url(#adminRevenueFill)" />}
        {revenueLine && <path d={revenueLine} fill="none" stroke="#0e5c4e" strokeWidth="3" strokeLinecap="round" />}
        {ordersLine && <path d={ordersLine} fill="none" stroke="#c45c26" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 4" />}
        {points.map((point, index) => (
          index % labelEvery === 0 || index === points.length - 1 ? (
            <text key={point.date} x={point.x} y={height - 4} textAnchor="middle" className="admin-chart-axis">
              {point.date.slice(5)}
            </text>
          ) : null
        ))}
      </svg>
      <div className="admin-chart-legend">
        <span><i className="legend-swatch legend-revenue" /> Revenue</span>
        <span><i className="legend-swatch legend-orders" /> Orders</span>
      </div>
    </div>
  );
}

function OrderStatusChart({
  pending,
  completed,
  cancelled,
  other,
}: {
  pending: number;
  completed: number;
  cancelled: number;
  other: number;
}) {
  const slices = [
    { label: "Pending / confirmed", value: pending, color: "#2f5aa8" },
    { label: "Delivered", value: completed, color: "#0e5c4e" },
    { label: "Cancelled", value: cancelled, color: "#c45c26" },
    { label: "Other", value: other, color: "#8a9a94" },
  ].filter((slice) => slice.value > 0);

  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const size = 180;
  const radius = 68;
  const cx = size / 2;
  const cy = size / 2;
  let angle = -Math.PI / 2;

  const arcs = slices.map((slice) => {
    const sweep = (slice.value / total) * Math.PI * 2;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const large = sweep > Math.PI ? 1 : 0;
    const x1 = cx + radius * Math.cos(start);
    const y1 = cy + radius * Math.sin(start);
    const x2 = cx + radius * Math.cos(end);
    const y2 = cy + radius * Math.sin(end);
    return {
      ...slice,
      d: `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`,
      pct: Math.round((slice.value / total) * 100),
    };
  });

  return (
    <div className="admin-chart-block admin-donut-block">
      <svg className="admin-donut-chart" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Order status breakdown">
        {arcs.length === 0 ? (
          <circle cx={cx} cy={cy} r={radius} fill="#e8eee9" />
        ) : (
          arcs.map((arc) => <path key={arc.label} d={arc.d} fill={arc.color} />)
        )}
        <circle cx={cx} cy={cy} r={36} fill="#f7faf8" />
        <text x={cx} y={cy + 4} textAnchor="middle" className="admin-donut-total">{total}</text>
      </svg>
      <ul className="admin-chart-legend-list">
        {arcs.map((arc) => (
          <li key={arc.label}>
            <span className="legend-dot" style={{ background: arc.color }} />
            <span>{arc.label}</span>
            <strong>{arc.value} · {arc.pct}%</strong>
          </li>
        ))}
        {arcs.length === 0 && <li className="admin-muted">No orders in this range.</li>}
      </ul>
    </div>
  );
}

function BarChart({
  items,
  valueKey,
  labelKey,
  formatValue,
}: {
  items: Array<Record<string, string | number>>;
  valueKey: string;
  labelKey: string;
  formatValue: (value: number) => string;
}) {
  const max = Math.max(...items.map((item) => Number(item[valueKey]) || 0), 1);
  if (items.length === 0) {
    return <p className="admin-muted">No data in this range.</p>;
  }
  return (
    <div className="admin-bar-chart" role="img" aria-label="Bar chart">
      {items.map((item) => {
        const value = Number(item[valueKey]) || 0;
        const width = Math.max(6, Math.round((value / max) * 100));
        return (
          <div key={String(item[labelKey])} className="admin-bar-row">
            <span title={String(item[labelKey])}>{String(item[labelKey])}</span>
            <div className="admin-bar-track">
              <div className="admin-bar-fill" style={{ width: `${width}%` }} />
            </div>
            <strong>{formatValue(value)}</strong>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminOverviewPage() {
  const [range, setRange] = useState("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const initialCache = readInstantCache<Overview>("/api/admin/overview?range=30d");
  const [data, setData] = useState<Overview | null>(() => initialCache);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => initialCache === null);

  useEffect(() => {
    let active = true;
    async function load() {
      const params = new URLSearchParams({ range });
      if (range === "custom") {
        if (customFrom) params.set("from", customFrom);
        if (customTo) params.set("to", customTo);
      }
      const url = `/api/admin/overview?${params.toString()}`;
      const cached = readInstantCache<Overview>(url);
      if (cached && active) {
        setData(cached);
        setLoading(false);
      }
      setError("");
      try {
        const body = await fetchInstantJson<Overview>(url);
        if (active) setData(body);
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

  const otherOrders = data
    ? Math.max(
      0,
      data.metrics.total_orders_in_range
        - data.metrics.pending_orders
        - data.metrics.completed_orders
        - data.metrics.cancelled_orders,
    )
    : 0;

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Marketplace control center</h1>
          <p>Live revenue, orders, sellers, and catalog health from your database.</p>
        </div>
        <div className="admin-page-actions">
          <Link className="button button-secondary" href="/admin/admins">Admin team</Link>
          <Link className="button button-secondary" href="/admin/applications">Review applications</Link>
        </div>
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

      {loading && !data && (
        <div className="admin-metric-grid admin-metric-grid-dense" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="motion-skeleton" style={{ height: 74 }} />
          ))}
        </div>
      )}
      {error && <div className="admin-empty" role="alert">{error}</div>}
      {data?.hint && <p className="admin-hint">{data.hint}</p>}

      {data && (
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

          <div className="admin-split admin-charts-row">
            <section className="admin-panel">
              <h2>Revenue & sales trend</h2>
              <DualTrendChart series={data.series} />
            </section>
            <section className="admin-panel">
              <h2>Order status mix</h2>
              <OrderStatusChart
                pending={data.metrics.pending_orders}
                completed={data.metrics.completed_orders}
                cancelled={data.metrics.cancelled_orders}
                other={otherOrders}
              />
            </section>
          </div>

          <div className="admin-split" style={{ marginTop: 16 }}>
            <section className="admin-panel">
              <h2>Top products by revenue</h2>
              <BarChart
                items={data.top_products.map((item) => ({
                  name: item.name,
                  revenue: item.revenue,
                }))}
                labelKey="name"
                valueKey="revenue"
                formatValue={formatMoney}
              />
            </section>
            <section className="admin-panel">
              <h2>Top sellers by revenue</h2>
              <BarChart
                items={data.top_sellers.map((item) => ({
                  name: item.name || `${item.seller_id.slice(0, 8)}…`,
                  revenue: item.revenue,
                }))}
                labelKey="name"
                valueKey="revenue"
                formatValue={formatMoney}
              />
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

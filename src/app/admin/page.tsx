"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Overview = {
  metrics: {
    total_users: number;
    approved_sellers: number;
    pending_applications: number;
    total_products: number;
    active_products: number;
    total_orders: number;
  };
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
};

export default function AdminOverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/admin/overview");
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
  }, []);

  if (loading) {
    return <div className="admin-empty">Loading dashboard…</div>;
  }
  if (error || !data) {
    return <div className="admin-empty" role="alert">{error || "Unable to load overview"}</div>;
  }

  const cards = [
    { label: "Registered users", value: data.metrics.total_users },
    { label: "Approved sellers", value: data.metrics.approved_sellers },
    { label: "Pending applications", value: data.metrics.pending_applications },
    { label: "Total products", value: data.metrics.total_products },
    { label: "Active products", value: data.metrics.active_products },
    { label: "Orders", value: data.metrics.total_orders },
  ];

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Dashboard overview</h1>
          <p>Live marketplace metrics from the database.</p>
        </div>
        <Link className="button button-secondary" href="/admin/applications">Review applications</Link>
      </header>

      <div className="admin-metric-grid">
        {cards.map((card) => (
          <article key={card.label} className="admin-metric-card">
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </article>
        ))}
      </div>

      <div className="admin-split">
        <section className="admin-panel">
          <h2>Recent seller applications</h2>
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

        <section className="admin-panel">
          <h2>Recent admin activity</h2>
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
      </div>

      {data.warnings && data.warnings.length > 0 && (
        <p className="admin-hint">
          Some queries returned warnings. Confirm migrations/008_admin_seller_applications.sql is applied.
        </p>
      )}
    </section>
  );
}

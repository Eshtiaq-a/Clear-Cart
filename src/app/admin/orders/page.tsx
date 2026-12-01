"use client";

import { useEffect, useState } from "react";

type OrderRow = {
  id: string;
  user_id: string;
  total: number;
  status: string;
  created_at: string;
};

export default function AdminOrdersPage() {
  const [items, setItems] = useState<OrderRow[]>([]);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/admin/orders");
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || "Unable to load orders");
        if (active) {
          setItems(body.items ?? []);
          setHint(body.hint || "");
        }
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load orders");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Orders</h1>
          <p>Recent marketplace orders.</p>
        </div>
      </header>

      {hint && <p className="admin-hint">{hint}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {loading ? (
        <div className="admin-empty">Loading orders…</div>
      ) : items.length === 0 ? (
        <div className="admin-empty">No orders found.</div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Status</th>
                <th>Total</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.id.slice(0, 8)}…</strong>
                    <span>{item.user_id.slice(0, 8)}…</span>
                  </td>
                  <td>{item.status}</td>
                  <td>৳{Number(item.total).toLocaleString("en-BD")}</td>
                  <td>{new Date(item.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

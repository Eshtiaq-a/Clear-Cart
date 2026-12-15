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
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/orders");
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to load orders");
      setItems(body.items ?? []);
      setHint(body.hint || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load orders");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function updateStatus(orderId: string, status: string) {
    setBusyId(orderId);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update order");
      setSuccess(`Order updated to ${status}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update order");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Orders</h1>
          <p>Review marketplace orders and update fulfillment status.</p>
        </div>
      </header>

      {hint && <p className="admin-hint">{hint}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation" role="status">{success}</p>}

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
                <th>Update</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.id.slice(0, 8)}…</strong>
                    <span>{item.user_id.slice(0, 8)}…</span>
                  </td>
                  <td><span className={`admin-status status-${item.status === "delivered" ? "approved" : item.status === "cancelled" ? "rejected" : "pending"}`}>{item.status}</span></td>
                  <td>৳{Number(item.total).toLocaleString("en-BD")}</td>
                  <td>{new Date(item.created_at).toLocaleString()}</td>
                  <td>
                    <select
                      defaultValue={item.status}
                      disabled={busyId === item.id}
                      onChange={(event) => void updateStatus(item.id, event.target.value)}
                    >
                      <option value="pending">pending</option>
                      <option value="confirmed">confirmed</option>
                      <option value="delivered">delivered</option>
                      <option value="cancelled">cancelled</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

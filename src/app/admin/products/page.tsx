"use client";

import { FormEvent, useEffect, useState } from "react";

type ProductRow = {
  id: string;
  name: string;
  category: string;
  original_price: number;
  discounted_price: number;
  stock: number;
  seller_id: string | null;
  deleted_at: string | null;
  created_at: string;
  expiry_date?: string | null;
  date_type?: string | null;
  storage_instructions?: string | null;
  product_condition?: string | null;
};

export default function AdminProductsPage() {
  const [items, setItems] = useState<ProductRow[]>([]);
  const [q, setQ] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (includeDeleted) params.set("includeDeleted", "1");
      const response = await fetch(`/api/admin/products?${params.toString()}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to load products");
      setItems(body.items ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load products");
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

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void load();
  }

  async function moderate(productId: string, action: "archive" | "restore", name: string) {
    const label = action === "archive" ? `archive "${name}"` : `restore "${name}"`;
    if (!window.confirm(`Are you sure you want to ${label}?`)) return;
    setBusyId(productId);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/products/${productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update product");
      setSuccess(action === "archive" ? "Product archived." : "Product restored.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update product");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Product moderation</h1>
          <p>Search listings and archive or restore products from the live catalog.</p>
        </div>
      </header>

      <form className="admin-toolbar" onSubmit={onSearch}>
        <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search products…" />
        <label className="admin-check">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(event) => setIncludeDeleted(event.target.checked)}
          />
          Include archived
        </label>
        <button className="button button-secondary" type="submit">Filter</button>
      </form>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation" role="status">{success}</p>}

      {loading ? (
        <div className="admin-empty">Loading products…</div>
      ) : items.length === 0 ? (
        <div className="admin-empty">No products found.</div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Expiry transparency</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Moderate</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <span>{item.category}</span>
                  </td>
                  <td>
                    <span>
                      {item.date_type === "use_by" ? "Use by" : item.date_type === "best_before" ? "Best before" : "Date"}
                      {": "}
                      {item.expiry_date || "missing"}
                    </span>
                    {item.product_condition ? <span>Condition: {item.product_condition}</span> : null}
                    {item.storage_instructions ? <span>{item.storage_instructions}</span> : null}
                  </td>
                  <td>৳{Number(item.discounted_price).toLocaleString("en-BD")}</td>
                  <td>{item.stock}</td>
                  <td>
                    <span className={`admin-status status-${item.deleted_at ? "rejected" : "approved"}`}>
                      {item.deleted_at ? "Archived" : "Active"}
                    </span>
                  </td>
                  <td>
                    {item.deleted_at ? (
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={busyId === item.id}
                        onClick={() => void moderate(item.id, "restore", item.name)}
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button button-ghost"
                        disabled={busyId === item.id}
                        onClick={() => void moderate(item.id, "archive", item.name)}
                      >
                        Archive
                      </button>
                    )}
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

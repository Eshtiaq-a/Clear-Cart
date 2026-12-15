"use client";

import { FormEvent, useEffect, useState } from "react";

type Application = {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  shop_name: string;
  business_description: string;
  product_categories: string;
  products_plan: string;
  address: string;
  status: "pending" | "approved" | "rejected";
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export default function AdminApplicationsPage() {
  const [items, setItems] = useState<Application[]>([]);
  const [status, setStatus] = useState("pending");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Application | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load(nextStatus = status, nextQ = q) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (nextStatus) params.set("status", nextStatus);
      if (nextQ) params.set("q", nextQ);
      const response = await fetch(`/api/admin/applications?${params.toString()}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to load applications");
      setItems(body.items ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load applications");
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

  async function review(decision: "approved" | "rejected") {
    if (!selected) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/applications/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          rejection_reason: decision === "rejected" ? rejectionReason : null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to review application");
      setSuccess(decision === "approved" ? "Application approved." : "Application rejected.");
      setSelected(null);
      setRejectionReason("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to review application");
    } finally {
      setBusy(false);
    }
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void load(status, q);
  }

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Seller applications</h1>
          <p>Review applicants before granting seller dashboard access.</p>
        </div>
      </header>

      <form className="admin-toolbar" onSubmit={onSearch}>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search name, shop, email…"
        />
        <select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <button className="button button-secondary" type="submit">Filter</button>
      </form>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation" role="status">{success}</p>}

      {loading ? (
        <div className="admin-empty">Loading applications…</div>
      ) : items.length === 0 ? (
        <div className="admin-empty">No applications match this filter.</div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Shop</th>
                <th>Applicant</th>
                <th>Status</th>
                <th>Submitted</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.shop_name}</strong>
                    <span>{item.product_categories}</span>
                  </td>
                  <td>
                    <strong>{item.full_name}</strong>
                    <span>{item.email}</span>
                  </td>
                  <td><span className={`admin-status status-${item.status}`}>{item.status}</span></td>
                  <td>{new Date(item.created_at).toLocaleDateString()}</td>
                  <td>
                    <button type="button" className="button button-ghost" onClick={() => setSelected(item)}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="product-analytics-overlay" role="presentation" onClick={() => setSelected(null)}>
          <div className="admin-review-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <header>
              <div>
                <p className="eyebrow">Application review</p>
                <h2>{selected.shop_name}</h2>
              </div>
              <button type="button" onClick={() => setSelected(null)}>Close</button>
            </header>
            <dl className="admin-review-grid">
              <div><dt>Applicant</dt><dd>{selected.full_name}</dd></div>
              <div><dt>Email</dt><dd>{selected.email}</dd></div>
              <div><dt>Phone</dt><dd>{selected.phone}</dd></div>
              <div><dt>Address</dt><dd>{selected.address}</dd></div>
              <div><dt>Categories</dt><dd>{selected.product_categories}</dd></div>
              <div><dt>Status</dt><dd>{selected.status}</dd></div>
              <div className="full"><dt>Business description</dt><dd>{selected.business_description}</dd></div>
              <div className="full"><dt>Products planned</dt><dd>{selected.products_plan}</dd></div>
              {selected.rejection_reason && (
                <div className="full"><dt>Rejection reason</dt><dd>{selected.rejection_reason}</dd></div>
              )}
            </dl>
            {selected.status === "pending" && (
              <div className="admin-review-actions">
                <label>
                  Rejection reason
                  <textarea
                    value={rejectionReason}
                    onChange={(event) => setRejectionReason(event.target.value)}
                    placeholder="Required when rejecting"
                    rows={3}
                  />
                </label>
                <div>
                  <button className="button button-primary" type="button" disabled={busy} onClick={() => void review("approved")}>
                    {busy ? "Working…" : "Approve seller"}
                  </button>
                  <button className="button button-secondary" type="button" disabled={busy} onClick={() => void review("rejected")}>
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

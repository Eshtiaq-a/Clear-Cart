"use client";

import { FormEvent, useEffect, useState } from "react";

type UserRow = {
  id: string;
  full_name: string | null;
  email?: string | null;
  is_seller: boolean;
  is_admin: boolean;
  created_at: string;
  application_status: string | null;
};

export default function AdminUsersPage() {
  const [items, setItems] = useState<UserRow[]>([]);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [loading, setLoading] = useState(true);

  async function load(nextRole = role, nextQ = q) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (nextRole) params.set("role", nextRole);
      if (nextQ) params.set("q", nextQ);
      const response = await fetch(`/api/admin/users?${params.toString()}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to load users");
      setItems(body.items ?? []);
      setHint(typeof body.hint === "string" ? body.hint : "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load users");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void load(role, q);
  }

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Users</h1>
          <p>Registered accounts, seller status, and application state.</p>
        </div>
      </header>

      <form className="admin-toolbar" onSubmit={onSearch}>
        <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search name or id…" />
        <select value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="">All roles</option>
          <option value="customer">Customers</option>
          <option value="seller">Sellers</option>
          <option value="admin">Admins</option>
        </select>
        <button className="button button-secondary" type="submit">Filter</button>
      </form>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {hint && <p className="admin-hint" role="status">{hint}</p>}
      {loading ? (
        <div className="admin-empty">Loading users…</div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Application</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.full_name || "Unnamed user"}</strong>
                    <span>{item.email || `${item.id.slice(0, 8)}…`}</span>
                  </td>
                  <td>
                    {item.is_admin ? "Admin" : item.is_seller ? "Seller" : "Customer"}
                  </td>
                  <td>{item.application_status || "—"}</td>
                  <td>{new Date(item.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

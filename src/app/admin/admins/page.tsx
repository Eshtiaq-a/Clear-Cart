"use client";

import { FormEvent, useEffect, useState } from "react";

type AdminRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  admin_role: string;
  account_status: string;
  created_at: string;
};

export default function AdminTeamPage() {
  const [items, setItems] = useState<AdminRow[]>([]);
  const [viewerRole, setViewerRole] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "super_admin">("admin");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/admins");
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to load admins");
      setItems(body.items ?? []);
      setViewerRole(body.viewer?.admin_role ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load admins");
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

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    if (!window.confirm(`Add ${email} as ${role === "super_admin" ? "Super Admin" : "Admin"}?`)) {
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to add admin");
      setSuccess(`${email} is now ${role === "super_admin" ? "a Super Admin" : "an Admin"}.`);
      setEmail("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to add admin");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(userId: string, label: string) {
    if (!window.confirm(`Revoke admin access from ${label}?`)) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_admin_role", role: "none" }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to revoke admin");
      setSuccess("Admin access revoked.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to revoke admin");
    } finally {
      setBusy(false);
    }
  }

  const isSuperAdmin = viewerRole === "super_admin";

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">{isSuperAdmin ? "Super Admin" : "Admin"}</p>
          <h1>Admin team</h1>
          <p>
            {isSuperAdmin
              ? "Add existing users to the admin panel by email. Only Super Admins can do this."
              : "View who has admin access. Ask a Super Admin to grant new admin seats."}
          </p>
        </div>
      </header>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation" role="status">{success}</p>}

      {isSuperAdmin && (
        <form className="admin-panel admin-add-admin" onSubmit={onAdd}>
          <h2>Add admin</h2>
          <p className="admin-muted">The person must already have a Clear Cart account.</p>
          <div className="admin-toolbar">
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="user@example.com"
            />
            <select value={role} onChange={(event) => setRole(event.target.value as "admin" | "super_admin")}>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button className="button button-primary" type="submit" disabled={busy || !email.trim()}>
              Add to admin panel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="admin-empty">Loading admin team…</div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Admin</th>
                <th>Role</th>
                <th>Status</th>
                <th>Since</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.full_name || "Unnamed admin"}</strong>
                    <span>{item.email || `${item.id.slice(0, 8)}…`}</span>
                  </td>
                  <td>
                    <span className={`admin-role-badge ${item.admin_role === "super_admin" ? "is-super" : ""}`}>
                      {item.admin_role === "super_admin" ? "Super Admin" : "Admin"}
                    </span>
                  </td>
                  <td>
                    <span className={`admin-status status-${item.account_status || "active"}`}>
                      {item.account_status || "active"}
                    </span>
                  </td>
                  <td>{new Date(item.created_at).toLocaleDateString()}</td>
                  <td>
                    {isSuperAdmin && item.admin_role !== "super_admin" && (
                      <button
                        type="button"
                        className="button button-ghost"
                        disabled={busy}
                        onClick={() => void revoke(item.id, item.email || item.full_name || "this admin")}
                      >
                        Revoke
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

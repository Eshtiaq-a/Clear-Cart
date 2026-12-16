"use client";

import { FormEvent, useEffect, useState } from "react";
import { fetchInstantJson, readInstantCache, writeInstantCache } from "@/lib/instant-cache";

type UserRow = {
  id: string;
  full_name: string | null;
  email?: string | null;
  is_seller: boolean;
  is_admin: boolean;
  admin_role?: string | null;
  account_status?: string;
  flagged?: boolean;
  created_at: string;
  application_status: string | null;
};

type UserDetail = {
  profile: UserRow & {
    phone?: string | null;
    admin_notes?: string | null;
    flag_reason?: string | null;
    last_sign_in_at?: string | null;
    status_updated_at?: string | null;
  };
  orders: Array<{ id: string; total: number; status: string; created_at: string }>;
  applications: Array<{ id: string; shop_name: string; status: string; created_at: string; rejection_reason: string | null; phone?: string | null }>;
  products: Array<{ id: string; name: string; stock: number; discounted_price: number; deleted_at: string | null }>;
  activity?: Array<{ id: string; action: string; target_type: string; target_id: string | null; created_at: string }>;
  reviews_note?: string;
};

type UsersApiPayload = {
  items?: UserRow[];
  viewer?: { admin_role?: string | null };
  hint?: string;
};

export default function AdminUsersPage() {
  const initialUsers = readInstantCache<UsersApiPayload>("/api/admin/users?");
  const [items, setItems] = useState<UserRow[]>(() => initialUsers?.items ?? []);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [registeredFrom, setRegisteredFrom] = useState("");
  const [registeredTo, setRegisteredTo] = useState("");
  const [viewerRole, setViewerRole] = useState<string | null>(
    () => initialUsers?.viewer?.admin_role ?? null,
  );
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [hint, setHint] = useState(() =>
    typeof initialUsers?.hint === "string" ? initialUsers.hint : "",
  );
  const [loading, setLoading] = useState(() => initialUsers === null);
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [flagReason, setFlagReason] = useState("");

  async function load(nextRole = role, nextStatus = status, nextQ = q, silent = false) {
    const params = new URLSearchParams();
    if (nextRole) params.set("role", nextRole);
    if (nextStatus) params.set("status", nextStatus);
    if (nextQ) params.set("q", nextQ);
    if (registeredFrom) params.set("registered_from", registeredFrom);
    if (registeredTo) params.set("registered_to", registeredTo);
    const url = `/api/admin/users?${params.toString()}`;
    const cached = readInstantCache<UsersApiPayload>(url);
    if (cached) {
      setItems(cached.items ?? []);
      setViewerRole(cached.viewer?.admin_role ?? null);
      setHint(typeof cached.hint === "string" ? cached.hint : "");
      setLoading(false);
    } else if (!silent && items.length === 0) {
      setLoading(true);
    }
    setError("");
    try {
      const body = await fetchInstantJson<UsersApiPayload>(url, { force: silent });
      setItems(body.items ?? []);
      setViewerRole(body.viewer?.admin_role ?? null);
      setHint(typeof body.hint === "string" ? body.hint : "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load users");
    } finally {
      setLoading(false);
    }
  }

  async function openUser(id: string) {
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/users/${id}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to load user");
      setDetail(body as UserDetail);
      setAdminNotes(body.profile?.admin_notes || "");
      setFlagReason(body.profile?.flag_reason || "");
      setNote("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load user");
    }
  }

  async function setAccountStatus(nextStatus: "active" | "suspended" | "banned") {
    if (!detail) return;
    const label = nextStatus === "active" ? "restore" : nextStatus;
    if (!window.confirm(`Are you sure you want to ${label} this account?`)) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/users/${detail.profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_status", status: nextStatus, note }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update account");
      setSuccess(`Account marked as ${nextStatus}.`);
      setItems((prev) => {
        const next = prev.map((u) =>
          u.id === detail.profile.id ? { ...u, account_status: nextStatus } : u,
        );
        writeInstantCache("/api/admin/users?", { items: next, viewer: { admin_role: viewerRole }, hint });
        return next;
      });
      await openUser(detail.profile.id);
      void load(role, status, q, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update account");
    } finally {
      setBusy(false);
    }
  }

  async function saveFlags(flagged: boolean) {
    if (!detail) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${detail.profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_flags",
          flagged,
          flag_reason: flagReason,
          admin_notes: adminNotes,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update flags");
      setSuccess(flagged ? "Account flagged." : "Notes/flags saved.");
      setItems((prev) => prev.map((u) => (u.id === detail.profile.id ? { ...u, flagged } : u)));
      await openUser(detail.profile.id);
      void load(role, status, q, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update flags");
    } finally {
      setBusy(false);
    }
  }

  async function setAdminRole(nextRole: "none" | "admin" | "super_admin") {
    if (!detail) return;
    const label = nextRole === "none" ? "revoke admin access from" : `promote to ${nextRole.replace("_", " ")}`;
    if (!window.confirm(`Are you sure you want to ${label} this user?`)) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/users/${detail.profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_admin_role", role: nextRole }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to update admin role");
      setSuccess(nextRole === "none" ? "Admin access revoked." : `User is now ${nextRole.replace("_", " ")}.`);
      await openUser(detail.profile.id);
      void load(role, status, q, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update admin role");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(role, status, q, initialUsers !== null);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void load(role, status, q);
  }

  const isSuperAdmin = viewerRole === "super_admin";

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>User management</h1>
          <p>Search accounts, review history, and suspend or ban when needed.</p>
        </div>
      </header>

      <form className="admin-toolbar" onSubmit={onSearch}>
        <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search name, email, phone, or id…" />
        <select value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="">All roles</option>
          <option value="customer">Customers</option>
          <option value="seller">Sellers</option>
          <option value="admin">Admins</option>
        </select>
        <select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="banned">Banned</option>
          <option value="flagged">Flagged</option>
        </select>
        <input type="date" value={registeredFrom} onChange={(event) => setRegisteredFrom(event.target.value)} aria-label="Registered from" />
        <input type="date" value={registeredTo} onChange={(event) => setRegisteredTo(event.target.value)} aria-label="Registered to" />
        <button className="button button-secondary" type="submit">Filter</button>
      </form>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation" role="status">{success}</p>}
      {hint && <p className="admin-hint" role="status">{hint}</p>}

      {loading && items.length === 0 ? (
        <div className="motion-skeleton" style={{ height: 220 }} aria-busy="true" />
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>Application</th>
                <th>Joined</th>
                <th />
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
                    {item.is_admin
                      ? (
                        <span className={`admin-role-badge ${item.admin_role === "super_admin" ? "is-super" : ""}`}>
                          {item.admin_role === "super_admin" ? "Super Admin" : "Admin"}
                        </span>
                      )
                      : item.is_seller ? "Seller" : "Customer"}
                  </td>
                  <td>
                    <span className={`admin-status status-${item.account_status || "active"}`}>
                      {item.account_status || "active"}
                    </span>
                    {item.flagged ? <span className="admin-status status-pending">flagged</span> : null}
                  </td>
                  <td>{item.application_status || "—"}</td>
                  <td>{new Date(item.created_at).toLocaleDateString()}</td>
                  <td>
                    <button type="button" className="button button-ghost" onClick={() => void openUser(item.id)}>
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detail && (
        <div className="product-analytics-overlay" role="presentation" onClick={() => setDetail(null)}>
          <div className="admin-review-modal admin-user-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <header>
              <div>
                <p className="eyebrow">User profile</p>
                <h2>{detail.profile.full_name || "Unnamed user"}</h2>
                <p className="admin-muted">
                  {detail.profile.email || detail.profile.id}
                  {detail.profile.phone ? ` · ${detail.profile.phone}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => setDetail(null)}>Close</button>
            </header>

            <dl className="admin-review-grid">
              <div><dt>Status</dt><dd>{detail.profile.account_status || "active"}</dd></div>
              <div>
                <dt>Role</dt>
                <dd>
                  {detail.profile.is_admin
                    ? (detail.profile.admin_role === "super_admin" ? "Super Admin" : "Admin")
                    : detail.profile.is_seller ? "Seller" : "Customer"}
                </dd>
              </div>
              <div><dt>Joined</dt><dd>{new Date(detail.profile.created_at).toLocaleString()}</dd></div>
              <div><dt>Last sign-in</dt><dd>{detail.profile.last_sign_in_at ? new Date(detail.profile.last_sign_in_at).toLocaleString() : "—"}</dd></div>
            </dl>

            <div className="admin-review-actions">
              <label>
                Action note
                <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="Optional note for audit/history" />
              </label>
              <div>
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => void setAccountStatus("suspended")}>Suspend</button>
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => void setAccountStatus("banned")}>Ban</button>
                <button className="button button-primary" type="button" disabled={busy} onClick={() => void setAccountStatus("active")}>Restore active</button>
              </div>
              <label>
                Internal admin notes
                <textarea value={adminNotes} onChange={(event) => setAdminNotes(event.target.value)} rows={3} />
              </label>
              <label>
                Flag reason
                <input value={flagReason} onChange={(event) => setFlagReason(event.target.value)} placeholder="Optional" />
              </label>
              <div>
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => void saveFlags(true)}>Flag suspicious</button>
                <button className="button button-ghost" type="button" disabled={busy} onClick={() => void saveFlags(false)}>Save notes / clear flag</button>
              </div>

              {isSuperAdmin && (
                <div>
                  <p className="admin-muted">Super Admin controls — or use Admin team → Add admin</p>
                  <button className="button button-secondary" type="button" disabled={busy} onClick={() => void setAdminRole("admin")}>Add as Admin</button>
                  <button className="button button-secondary" type="button" disabled={busy} onClick={() => void setAdminRole("super_admin")}>Make Super Admin</button>
                  <button className="button button-ghost" type="button" disabled={busy} onClick={() => void setAdminRole("none")}>Revoke admin</button>
                </div>
              )}
            </div>

            <div className="admin-split" style={{ marginTop: 18 }}>
              <section>
                <h3>Orders</h3>
                {detail.orders.length === 0 ? <p className="admin-muted">No orders.</p> : (
                  <ul className="admin-list">
                    {detail.orders.map((order) => (
                      <li key={order.id}>
                        <div>
                          <strong>{order.id.slice(0, 8)}…</strong>
                          <span>{order.status}</span>
                        </div>
                        <span>৳{Number(order.total).toLocaleString("en-BD")}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3>Seller applications</h3>
                {detail.applications.length === 0 ? <p className="admin-muted">None.</p> : (
                  <ul className="admin-list">
                    {detail.applications.map((app) => (
                      <li key={app.id}>
                        <div>
                          <strong>{app.shop_name}</strong>
                          <span>{app.status}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {detail.products.length > 0 && (
              <section style={{ marginTop: 18 }}>
                <h3>Seller products</h3>
                <ul className="admin-list">
                  {detail.products.map((product) => (
                    <li key={product.id}>
                      <div>
                        <strong>{product.name}</strong>
                        <span>{product.deleted_at ? "deleted" : `stock ${product.stock}`}</span>
                      </div>
                      <span>৳{Number(product.discounted_price).toLocaleString("en-BD")}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section style={{ marginTop: 18 }}>
              <h3>Account activity</h3>
              {(detail.activity ?? []).length === 0 ? (
                <p className="admin-muted">No audited admin actions for this user yet.</p>
              ) : (
                <ul className="admin-list">
                  {(detail.activity ?? []).map((item) => (
                    <li key={item.id}>
                      <div>
                        <strong>{item.action.replaceAll("_", " ")}</strong>
                        <span>{item.target_type}</span>
                      </div>
                      <span className="admin-muted">{new Date(item.created_at).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              )}
              {detail.reviews_note && <p className="admin-muted" style={{ marginTop: 10 }}>{detail.reviews_note}</p>}
            </section>
          </div>
        </div>
      )}
    </section>
  );
}

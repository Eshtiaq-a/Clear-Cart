"use client";

import { useEffect, useState } from "react";
import { permissionsForRole, type AdminPermission } from "@/lib/admin-permissions";
import { fetchInstantJson, readInstantCache } from "@/lib/instant-cache";

const LABELS: Record<AdminPermission, string> = {
  analytics: "Analytics",
  user_management: "User management",
  seller_approval: "Seller approval",
  product_moderation: "Product moderation",
  order_management: "Order management",
  refund_management: "Refund management",
  platform_settings: "Platform settings",
  coupon_management: "Coupon management",
  content_management: "Content management",
  reviews_moderation: "Reviews moderation",
  admin_management: "Admin management",
};

export default function AdminSettingsPage() {
  const cachedAdmins = readInstantCache<{ viewer?: { admin_role?: string | null } }>(
    "/api/admin/admins",
  );
  const [role, setRole] = useState<string | null>(() => cachedAdmins?.viewer?.admin_role ?? null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const body = await fetchInstantJson<{ viewer?: { admin_role?: string | null } }>(
          "/api/admin/admins",
        );
        setRole(body.viewer?.admin_role ?? null);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Unable to load settings");
      }
    }
    void load();
  }, []);

  const permissions = role === "admin" || role === "super_admin"
    ? permissionsForRole(role)
    : [];

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">{role === "super_admin" ? "Super Admin" : "Admin"}</p>
          <h1>Platform settings & permissions</h1>
          <p>
            Live roles are Super Admin and Admin. Moderator / Support Staff can be added later
            without rewriting the permission map. Coupons, refunds, and reviews appear here as
            reserved capabilities until those marketplace modules exist.
          </p>
        </div>
      </header>

      {error && <p className="auth-error" role="alert">{error}</p>}

      <div className="admin-panel">
        <h2>Your role</h2>
        <p>
          <span className={`admin-role-badge ${role === "super_admin" ? "is-super" : ""}`}>
            {role === "super_admin" ? "Super Admin" : role === "admin" ? "Admin" : "Unknown"}
          </span>
        </p>
        <ul className="admin-list" style={{ marginTop: 16 }}>
          {permissions.map((permission) => (
            <li key={permission}>
              <div>
                <strong>{LABELS[permission]}</strong>
                <span>{permission}</span>
              </div>
              <span className="admin-status status-approved">allowed</span>
            </li>
          ))}
        </ul>
        {role === "admin" && (
          <p className="admin-muted" style={{ marginTop: 12 }}>
            Admin management (adding other admins) is Super Admin only.
          </p>
        )}
      </div>
    </section>
  );
}

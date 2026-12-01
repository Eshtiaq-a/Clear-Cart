import type { AdminRole } from "@/lib/authz";

/**
 * Scalable permission keys for marketplace admin controls.
 * Moderator / Support Staff roles are reserved for later — current live roles
 * are Super Admin and Admin only.
 */
export type AdminPermission =
  | "analytics"
  | "user_management"
  | "seller_approval"
  | "product_moderation"
  | "order_management"
  | "refund_management"
  | "platform_settings"
  | "coupon_management"
  | "content_management"
  | "reviews_moderation"
  | "admin_management";

const ADMIN_PERMISSIONS: AdminPermission[] = [
  "analytics",
  "user_management",
  "seller_approval",
  "product_moderation",
  "order_management",
  "refund_management",
  "platform_settings",
  "coupon_management",
  "content_management",
  "reviews_moderation",
];

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  admin: new Set(ADMIN_PERMISSIONS),
  super_admin: new Set<AdminPermission>([...ADMIN_PERMISSIONS, "admin_management"]),
};

export function permissionsForRole(role: AdminRole | null | undefined): AdminPermission[] {
  if (!role) return [];
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function hasAdminPermission(
  role: AdminRole | null | undefined,
  permission: AdminPermission,
): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) === true;
}

export function requirePermission(
  role: AdminRole | null | undefined,
  permission: AdminPermission,
): { ok: true } | { ok: false; error: string } {
  if (!hasAdminPermission(role, permission)) {
    return {
      ok: false,
      error: permission === "admin_management"
        ? "Only Super Admins can manage other admins"
        : "You do not have permission for this action",
    };
  }
  return { ok: true };
}

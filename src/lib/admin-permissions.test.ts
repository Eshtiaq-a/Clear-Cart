import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasAdminPermission, permissionsForRole, requirePermission } from "./admin-permissions.ts";

describe("admin permissions", () => {
  it("gives admins marketplace ops but not admin management", () => {
    assert.equal(hasAdminPermission("admin", "user_management"), true);
    assert.equal(hasAdminPermission("admin", "product_moderation"), true);
    assert.equal(hasAdminPermission("admin", "admin_management"), false);
    assert.equal(requirePermission("admin", "admin_management").ok, false);
  });

  it("gives super admins every permission including admin management", () => {
    const permissions = permissionsForRole("super_admin");
    assert.ok(permissions.includes("admin_management"));
    assert.ok(permissions.includes("analytics"));
    assert.equal(requirePermission("super_admin", "admin_management").ok, true);
  });
});

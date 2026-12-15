import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/admin-permissions";
import { requireAdmin } from "@/lib/authz";
import { revalidateCatalogCache } from "@/lib/cache-tags";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const permitted = requirePermission(authz.profile.admin_role, "product_moderation");
    if (!permitted.ok) {
      return NextResponse.json({ error: permitted.error }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const action = typeof body?.action === "string" ? body.action : "";
    if (action !== "archive" && action !== "restore") {
      return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
    }

    const { data, error } = await authz.supabase.rpc("admin_set_product_deleted", {
      p_product_id: id,
      p_deleted: action === "archive",
    });

    if (error) {
      return NextResponse.json({ error: error.message || "Unable to update product" }, { status: 400 });
    }

    revalidateCatalogCache();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Admin product PATCH error:", error);
    return NextResponse.json({ error: "Unable to update product" }, { status: 500 });
  }
}

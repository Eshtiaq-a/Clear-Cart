import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdmin } from "@/lib/authz";

export const metadata: Metadata = {
  title: "Admin | Clear Cart",
  robots: { index: false, follow: false },
};

export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const authz = await requireAdmin();
  if (!authz.ok) {
    if (authz.status === 401) redirect("/login");
    redirect("/account");
  }

  return (
    <AdminShell
      adminName={authz.profile.full_name}
      adminRole={authz.profile.admin_role}
    >
      {children}
    </AdminShell>
  );
}

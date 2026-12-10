"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/applications", label: "Seller applications" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/admins", label: "Admin team" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/evals", label: "AI evals" },
  { href: "/admin/settings", label: "Settings" },
];

export function AdminShell({
  children,
  adminName,
  adminRole,
}: {
  children: React.ReactNode;
  adminName?: string | null;
  adminRole?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isSuperAdmin = adminRole === "super_admin";
  const roleLabel = isSuperAdmin ? "Super Admin" : "Admin";

  async function logout() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <div className="admin-brand">
          <Link href="/">Clear Cart</Link>
          <span className={`admin-role-badge ${isSuperAdmin ? "is-super" : ""}`}>{roleLabel}</span>
        </div>
        <nav>
          {links.map((link) => {
            const active = pathname === link.href
              || (link.href !== "/admin" && pathname.startsWith(link.href));
            return (
              <Link key={link.href} href={link.href} className={active ? "active" : ""}>
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="admin-sidebar-foot">
          <p>{adminName || roleLabel}</p>
          <span className={`admin-role-badge ${isSuperAdmin ? "is-super" : ""}`}>{roleLabel}</span>
          <button type="button" onClick={logout}>Secure logout</button>
          <Link href="/">Back to storefront</Link>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}

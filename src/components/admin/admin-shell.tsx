"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/applications", label: "Seller applications" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/orders", label: "Orders" },
];

export function AdminShell({
  children,
  adminName,
}: {
  children: React.ReactNode;
  adminName?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();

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
          <Link href="/">Clear Cut</Link>
          <span>Admin</span>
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
          <p>{adminName || "Admin"}</p>
          <button type="button" onClick={logout}>Secure logout</button>
          <Link href="/">Back to storefront</Link>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}

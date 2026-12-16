"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  allocateFreshAuthSlot,
  type AuthSlot,
  getClientAuthSlot,
  isCurrentSlotSharedWithAnotherTab,
  withAuthSlotQuery,
} from "@/lib/auth-tab-slot";
import { prefetchInstantJson } from "@/lib/instant-cache";
import { createSupabaseBrowserClient, resetSupabaseBrowserClient } from "@/lib/supabase/client";

const links = [
  { href: "/admin", label: "Overview", apiUrl: "/api/admin/overview?range=30d" },
  {
    href: "/admin/applications",
    label: "Seller applications",
    apiUrl: "/api/admin/applications?status=pending",
  },
  { href: "/admin/users", label: "Users", apiUrl: "/api/admin/users?" },
  { href: "/admin/admins", label: "Admin team", apiUrl: "/api/admin/admins" },
  {
    href: "/admin/products",
    label: "Products",
    apiUrl: "/api/admin/products?includeDeleted=1",
  },
  { href: "/admin/orders", label: "Orders", apiUrl: "/api/admin/orders" },
  { href: "/admin/evals", label: "AI evals", apiUrl: "/api/admin/evals" },
  { href: "/admin/settings", label: "Settings", apiUrl: "/api/admin/admins" },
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
  const [tabSlot] = useState<AuthSlot>(() =>
    typeof window !== "undefined" ? getClientAuthSlot() : "default",
  );

  useEffect(() => {
    // Warm all admin section payloads in parallel so clicking Users, Orders,
    // Products, Applications, or Overview renders in 0ms with zero loading screens.
    prefetchInstantJson(links.map((item) => item.apiUrl));
  }, []);

  async function logout() {
    const currentSlot = getClientAuthSlot();
    if (isCurrentSlotSharedWithAnotherTab()) {
      const fresh = allocateFreshAuthSlot();
      router.replace(withAuthSlotQuery("/login", fresh));
      router.refresh();
      return;
    }
    const supabase = createSupabaseBrowserClient(currentSlot);
    await supabase.auth.signOut({ scope: "local" });
    resetSupabaseBrowserClient(currentSlot);
    window.dispatchEvent(new Event("clearcart:auth-changed"));
    router.replace(withAuthSlotQuery("/login", currentSlot));
    router.refresh();
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <div className="admin-brand">
          <Link href={withAuthSlotQuery("/", tabSlot)}>Clear Cart</Link>
          <span className={`admin-role-badge ${isSuperAdmin ? "is-super" : ""}`}>{roleLabel}</span>
        </div>
        <nav>
          {links.map((link) => {
            const active =
              pathname === link.href ||
              (link.href !== "/admin" && pathname.startsWith(link.href));
            return (
              <Link
                key={link.href}
                href={withAuthSlotQuery(link.href, tabSlot)}
                className={active ? "active" : ""}
                onMouseEnter={() => prefetchInstantJson([link.apiUrl])}
                onFocus={() => prefetchInstantJson([link.apiUrl])}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="admin-sidebar-foot">
          <p>{adminName || roleLabel}</p>
          <span className={`admin-role-badge ${isSuperAdmin ? "is-super" : ""}`}>{roleLabel}</span>
          <button type="button" onClick={() => void logout()}>Secure logout</button>
          <Link href={withAuthSlotQuery("/", tabSlot)}>Back to storefront</Link>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}

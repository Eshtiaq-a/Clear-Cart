import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Checkout | Clear Cart",
  robots: { index: false, follow: false },
};

export default async function CheckoutLayout({ children }: { children: React.ReactNode }) {
  await connection();
  let userId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  } catch (error) {
    console.error("Checkout auth lookup failed:", error);
  }

  if (!userId) {
    redirect("/login?next=/checkout");
  }

  return children;
}

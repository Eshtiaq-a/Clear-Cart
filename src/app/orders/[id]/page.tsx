import { notFound, redirect } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import {
  computeOrderImpact,
  FAO_CO2_CITATION,
  formatCo2eKg,
  formatWasteKg,
} from "@/lib/impact";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export default async function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: order, error } = await supabase
    .from("orders")
    .select(`
      id,
      total,
      status,
      created_at,
      order_items (
        id,
        quantity,
        price,
        original_price,
        products (
          name,
          image_url,
          category,
          original_price,
          stock_unit
        )
      )
    `)
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    // Fallback when original_price / stock_unit columns are missing.
    const fallback = await supabase
      .from("orders")
      .select(`
        id,
        total,
        status,
        created_at,
        order_items (
          id,
          quantity,
          price,
          products (
            name,
            image_url,
            category,
            original_price
          )
        )
      `)
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (fallback.error) throw fallback.error;
    if (!fallback.data) notFound();
    return renderOrder(fallback.data);
  }
  if (!order) notFound();
  return renderOrder(order);
}

function renderOrder(order: {
  id: string;
  total: number | string;
  status: string;
  order_items?: Array<{
    id: string;
    quantity: number;
    price: number;
    original_price?: number | null;
    products?: {
      name?: string | null;
      category?: string | null;
      original_price?: number | null;
      stock_unit?: string | null;
    } | Array<{
      name?: string | null;
      category?: string | null;
      original_price?: number | null;
      stock_unit?: string | null;
    }> | null;
  }> | null;
}) {
  const items = Array.isArray(order.order_items) ? order.order_items : [];
  const impact = computeOrderImpact(
    items.map((item) => {
      const product = Array.isArray(item.products) ? item.products[0] : item.products;
      return {
        quantity: Number(item.quantity) || 0,
        price: Number(item.price) || 0,
        originalPrice: Number(item.original_price ?? product?.original_price ?? item.price ?? 0),
        category: product?.category ?? null,
        stockUnit: product?.stock_unit === "kg" ? "kg" : "piece",
      };
    }),
    1,
  );

  return (
    <MarketplaceShell>
      <section className="container page-section narrow-page">
        <div className="page-intro">
          <p className="eyebrow">Order confirmed</p>
          <h1>Thank you for your order.</h1>
          <p>Cash on delivery — no payment was processed online.</p>
        </div>
        <div className="checkout-card">
          <p><strong>Order ID:</strong> {order.id}</p>
          <p><strong>Status:</strong> {order.status}</p>
          <p><strong>Total:</strong> ৳{Number(order.total).toLocaleString("en-BD")}</p>
          <div className="checkout-summary">
            {items.map((item) => {
              const product = Array.isArray(item.products) ? item.products[0] : item.products;
              return (
                <p key={item.id}>
                  <span>{product?.name ?? "Product"} × {item.quantity}</span>
                  <b>৳{(Number(item.price) * Number(item.quantity)).toLocaleString("en-BD")}</b>
                </p>
              );
            })}
          </div>
          <aside className="order-co2-receipt" aria-label="Verified CO₂ impact">
            <strong>Verified CO₂ impact</strong>
            <p>
              Waste avoided: <b>{formatWasteKg(impact.wasteKg)}</b>
              {" · "}
              CO₂e avoided: <b>{formatCo2eKg(impact.co2eKg)}</b>
            </p>
            <small>{FAO_CO2_CITATION}</small>
          </aside>
        </div>
      </section>
    </MarketplaceShell>
  );
}

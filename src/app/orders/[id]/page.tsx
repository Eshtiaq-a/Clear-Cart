import { notFound, redirect } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { PickupQrPass } from "@/components/pickup-qr-pass";
import { loadBuyerOrderById, type BuyerOrder } from "@/lib/buyer-orders";
import { derivePickupCode } from "@/lib/seller-orders";
import {
  computeOrderImpact,
  IMPACT_ESTIMATE_CITATION,
  IMPACT_METHODOLOGY_SHORT,
  isCompletedOrderStatus,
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

  const { order, error, notFound: missing } = await loadBuyerOrderById(supabase, user.id, id);
  if (missing) notFound();
  if (error || !order) {
    console.error("Order confirmation load error:", error);
    throw new Error(error || "Unable to load order");
  }

  return renderOrder(order);
}

function renderOrder(order: BuyerOrder) {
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
  const status = String(order.status || "");
  const statusKey = status.toLowerCase();
  const isCancelledOrFailed = [
    "cancelled",
    "canceled",
    "refunded",
    "partially_refunded",
    "failed",
  ].includes(statusKey);
  const showCompletedEstimate = isCompletedOrderStatus(status);
  const showPendingEstimate = statusKey === "pending";
  const pickupInfo = derivePickupCode(order.id, order.delivery_address);

  return (
    <MarketplaceShell>
      <section className="container page-section narrow-page">
        <div className="page-intro">
          <p className="eyebrow">Order confirmed</p>
          <h1>Thank you for your order.</h1>
          <p>
            {pickupInfo.mode === "pickup"
              ? "Free Store Pickup — present your QR Rescue Pass below at the seller counter."
              : "Cash on delivery — no payment was processed online."}
          </p>
        </div>
        <div className="checkout-card">
          {pickupInfo.mode === "pickup" && pickupInfo.code && !isCancelledOrFailed && (
            <PickupQrPass
              code={pickupInfo.code}
              orderId={order.id}
              note={pickupInfo.cleanAddress}
            />
          )}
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
          {isCancelledOrFailed ? (
            <aside className="order-co2-receipt" aria-label="Environmental impact">
              <strong>No environmental estimate</strong>
              <p>Cancelled, refunded, or failed orders are not counted toward waste or CO₂e estimates.</p>
            </aside>
          ) : showCompletedEstimate || showPendingEstimate ? (
            <aside className="order-co2-receipt" aria-label="Estimated food-waste impact">
              <strong>
                {showCompletedEstimate
                  ? "Estimated food-waste impact"
                  : "Potential estimate (order still pending)"}
              </strong>
              <p>
                Estimated food waste diverted: <b>{formatWasteKg(impact.wasteKg)}</b>
                {" · "}
                Estimated CO₂e: <b>{formatCo2eKg(impact.co2eKg)}</b>
              </p>
              <small>
                {IMPACT_ESTIMATE_CITATION} {IMPACT_METHODOLOGY_SHORT}
                {showPendingEstimate
                  ? " Pending orders are not included in platform totals until confirmed or delivered."
                  : ""}
              </small>
            </aside>
          ) : null}
        </div>
      </section>
    </MarketplaceShell>
  );
}

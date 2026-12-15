"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { useCart } from "@/components/cart-provider";
import { calculateCartTotals } from "@/lib/cart";
import { DELIVERY_LEAD_DAYS } from "@/lib/expiry";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";
import { productRepository } from "@/lib/products";
import type { Product } from "@/data/products";

function lineIsUnsellable(product: Product): boolean {
  return !assessExpiryTransparency({
    name: product.name,
    description: product.description,
    category: product.category,
    expiry_date: product.expiry_date ?? product.expiryDate ?? null,
    date_type: product.date_type ?? null,
  }).isPurchasable;
}

export default function CheckoutPage() {
  const router = useRouter();
  const [isPlacing, setIsPlacing] = useState(false);
  const [error, setError] = useState("");
  const { items, clearCart } = useCart();
  const totals = calculateCartTotals(items);

  const blockedLines = useMemo(
    () =>
      totals.lines.filter(({ product }) => lineIsUnsellable(product)),
    [totals.lines],
  );
  const checkoutBlocked = blockedLines.length > 0;

  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!items.length || checkoutBlocked || isPlacing) return;
    setError("");
    setIsPlacing(true);
    try {
      const response = await fetch("/api/checkout", { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to place order");
      }
      const order = await response.json() as { id: string };
      if (!order.id) {
        throw new Error("The order was created but no order ID was returned");
      }
      clearCart();
      router.replace(`/orders/${order.id}`);
      router.refresh();
    } catch (caughtError) {
      console.error("Place COD order error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to place order");
    } finally {
      setIsPlacing(false);
    }
  }

  return (
    <MarketplaceShell>
      <section className="container page-section narrow-page">
        <div className="page-intro">
          <p className="eyebrow">Checkout</p>
          <h1>Confirm your order</h1>
          <p>
            Clear Cart uses cash on delivery. Estimated delivery is about {DELIVERY_LEAD_DAYS} days.
            Items that fail the expiry rules (past a labelled date, or a use-by date inside the delivery window) cannot be ordered.
          </p>
        </div>
        <form className="checkout-card" onSubmit={placeOrder}>
          {totals.lines.length ? (
            <>
              <div className="checkout-payment" aria-label="Payment method">
                <strong>Payment method</strong>
                <div className="payment-option">
                  <span className="payment-option-title">Cash on delivery</span>
                  <span>Pay when your order arrives — no online card charge</span>
                </div>
              </div>

              <div className="checkout-summary" aria-label="Checkout totals">
                <strong className="checkout-summary-heading">Items</strong>
                {totals.lines.map(({ product, quantity }) => {
                  const blocked = lineIsUnsellable(product);
                  return (
                    <p key={product.id} className={blocked ? "checkout-line-blocked" : undefined}>
                      <span>
                        {product.name} × {quantity}
                        {blocked ? " — not eligible for sale" : ""}
                      </span>
                      <b>{productRepository.formatPrice(product.currentPrice * quantity)}</b>
                    </p>
                  );
                })}
                <hr />
                <p><span>Original total</span><b>{productRepository.formatPrice(totals.originalTotal)}</b></p>
                <p><span>Subtotal</span><b>{productRepository.formatPrice(totals.subtotal)}</b></p>
                {totals.savings > 0 && (
                  <p><span>You save</span><b>{productRepository.formatPrice(totals.savings)}</b></p>
                )}
                <p>
                  <span>Estimated delivery</span>
                  <b>{totals.delivery === 0 ? "Free" : productRepository.formatPrice(totals.delivery)}</b>
                </p>
                <p className="summary-total">
                  <span>Estimated total due on delivery</span>
                  <b>{productRepository.formatPrice(totals.estimatedTotal)}</b>
                </p>
              </div>

              {checkoutBlocked && (
                <p className="auth-error" role="alert">
                  Remove {blockedLines.map((line) => line.product.name).join(", ")} from your cart —{" "}
                  {blockedLines.length === 1 ? "it is" : "they are"} not eligible for sale under the expiry rules.
                  {" "}
                  <Link href="/cart">Return to cart</Link>
                </p>
              )}
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button
                className="button button-primary"
                type="submit"
                disabled={isPlacing || checkoutBlocked}
              >
                {isPlacing ? "Placing order…" : "Place cash-on-delivery order"}
              </button>
              <p className="checkout-reassure">
                Placing an order creates a COD request. You are not charged online.
              </p>
            </>
          ) : (
            <div className="empty-state">
              <strong>Nothing to check out</strong>
              <span>Add products to your cart before placing an order.</span>
              <Link className="button button-primary" href="/search">Browse products</Link>
            </div>
          )}
          <Link className="back-link" href="/cart">Return to cart</Link>
        </form>
      </section>
    </MarketplaceShell>
  );
}

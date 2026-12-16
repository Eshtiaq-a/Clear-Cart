"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { useCart } from "@/components/cart-provider";
import {
  calculateCartTotals,
  formatPickupDeliveryAddress,
  generatePickupVerificationCode,
  type FulfillmentMethod,
} from "@/lib/cart";
import { DELIVERY_LEAD_DAYS } from "@/lib/expiry";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";
import { validateDeliveryDetails } from "@/lib/checkout-details";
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
  const [step, setStep] = useState<"details" | "review">("details");
  const [fulfillment, setFulfillment] = useState<FulfillmentMethod>("cod");
  const [deliveryName, setDeliveryName] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupNote, setPickupNote] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIdempotencyKey(crypto.randomUUID());
      if (new URLSearchParams(window.location.search).get("mode") === "pickup") {
        setFulfillment("pickup");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const { items, clearCart } = useCart();
  const totals = calculateCartTotals(items, fulfillment);
  const pickupCode = useMemo(
    () => generatePickupVerificationCode(idempotencyKey || "RESCUE"),
    [idempotencyKey],
  );

  const blockedLines = useMemo(
    () => totals.lines.filter(({ product }) => lineIsUnsellable(product)),
    [totals.lines],
  );
  const checkoutBlocked = blockedLines.length > 0;

  const effectiveAddress =
    fulfillment === "pickup"
      ? formatPickupDeliveryAddress(
          pickupCode,
          pickupNote.trim() ||
            `Collect from ${totals.sellerBundles.map((b) => b.sellerName).join(", ") || "seller counter"}`,
        )
      : deliveryAddress;

  function reviewOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const delivery = validateDeliveryDetails({
      name: deliveryName,
      phone: deliveryPhone,
      address: effectiveAddress,
    });
    if (!delivery.ok) {
      setError(delivery.error);
      return;
    }
    setDeliveryName(delivery.value.name);
    setDeliveryPhone(delivery.value.phone);
    if (fulfillment === "cod") {
      setDeliveryAddress(delivery.value.address);
    }
    setStep("review");
  }

  async function placeOrder() {
    if (!items.length || checkoutBlocked || isPlacing || step !== "review" || !idempotencyKey) return;
    setError("");
    setIsPlacing(true);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          delivery_name: deliveryName,
          delivery_phone: deliveryPhone,
          delivery_address: effectiveAddress,
          expected_items: totals.lines.map(({ product, quantity }) => ({
            product_id: product.id,
            quantity,
          })),
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to place order");
      }
      const order = (await response.json()) as { id: string };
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
          <h1>Confirm your rescue order</h1>
          <p>
            Choose <strong>Free Store Pickup (৳0)</strong> with an instant QR Rescue Pass or{" "}
            <strong>Cash on Delivery</strong> (~{DELIVERY_LEAD_DAYS} days). Items that fail expiry safety gates cannot be ordered.
          </p>
        </div>
        <form
          className="checkout-card"
          onSubmit={
            step === "details"
              ? reviewOrder
              : (event) => {
                  event.preventDefault();
                  void placeOrder();
                }
          }
        >
          {totals.lines.length ? (
            <>
              <div className="checkout-payment" aria-label="Fulfillment method">
                <strong>Fulfillment method</strong>
                <div className="fulfillment-toggle" role="group" aria-label="Choose fulfillment method">
                  <button
                    type="button"
                    disabled={step === "review"}
                    className={fulfillment === "pickup" ? "fulfillment-btn active" : "fulfillment-btn"}
                    onClick={() => setFulfillment("pickup")}
                  >
                    🏪 Free Store Pickup (৳0 · QR Pass)
                  </button>
                  <button
                    type="button"
                    disabled={step === "review"}
                    className={fulfillment === "cod" ? "fulfillment-btn active" : "fulfillment-btn"}
                    onClick={() => setFulfillment("cod")}
                  >
                    🚚 Courier COD (~{DELIVERY_LEAD_DAYS} days)
                  </button>
                </div>
              </div>

              <div className="checkout-payment" aria-label="Delivery details">
                <strong>{fulfillment === "pickup" ? "Collector details" : "Delivery details"}</strong>
                {step === "details" ? (
                  <>
                    <label>
                      {fulfillment === "pickup" ? "Collector name" : "Recipient name"}
                      <input
                        required
                        value={deliveryName}
                        onChange={(event) => setDeliveryName(event.target.value)}
                        autoComplete="name"
                      />
                    </label>
                    <label>
                      Mobile number
                      <input
                        required
                        value={deliveryPhone}
                        onChange={(event) => setDeliveryPhone(event.target.value)}
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="01XXXXXXXXX"
                      />
                    </label>
                    {fulfillment === "cod" ? (
                      <label>
                        Address
                        <textarea
                          required
                          value={deliveryAddress}
                          onChange={(event) => setDeliveryAddress(event.target.value)}
                          autoComplete="street-address"
                          rows={3}
                          placeholder="House, road, area, city"
                        />
                      </label>
                    ) : (
                      <label>
                        Pickup time / counter note (optional)
                        <input
                          value={pickupNote}
                          onChange={(event) => setPickupNote(event.target.value)}
                          placeholder="e.g. Collecting today around 6:30 PM"
                        />
                        <small className="field-hint">
                          Your pickup pass code <b>{pickupCode}</b> will be issued immediately on confirmation.
                        </small>
                      </label>
                    )}
                  </>
                ) : (
                  <div className="payment-option">
                    <span className="payment-option-title">
                      {deliveryName} · {deliveryPhone}
                    </span>
                    <span>
                      {fulfillment === "pickup"
                        ? `Store Pickup Pass (${pickupCode}) — ${pickupNote || "Counter collection"}`
                        : deliveryAddress}
                    </span>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => setStep("details")}
                    >
                      Edit details
                    </button>
                  </div>
                )}
              </div>

              <div className="checkout-payment" aria-label="Payment method">
                <strong>Payment method</strong>
                <div className="payment-option">
                  <span className="payment-option-title">
                    {fulfillment === "pickup" ? "Cash at store counter" : "Cash on delivery"}
                  </span>
                  <span>
                    {fulfillment === "pickup"
                      ? "Pay the shop directly when verifying your QR Rescue Pass — zero courier charge"
                      : "Pay when your order arrives — no online card charge"}
                  </span>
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
                <p>
                  <span>Original total</span>
                  <b>{productRepository.formatPrice(totals.originalTotal)}</b>
                </p>
                <p>
                  <span>Subtotal</span>
                  <b>{productRepository.formatPrice(totals.subtotal)}</b>
                </p>
                {totals.savings > 0 && (
                  <p>
                    <span>You save</span>
                    <b>{productRepository.formatPrice(totals.savings)}</b>
                  </p>
                )}
                <p>
                  <span>{fulfillment === "pickup" ? "Store pickup fee" : "Estimated delivery"}</span>
                  <b>
                    {totals.delivery === 0
                      ? totals.allBundledSingleSeller && fulfillment === "cod"
                        ? "Free (Same-Seller Bundle)"
                        : "Free (৳0)"
                      : productRepository.formatPrice(totals.delivery)}
                  </b>
                </p>
                <p className="summary-total">
                  <span>
                    {fulfillment === "pickup"
                      ? "Total due on store collection"
                      : "Estimated total due on delivery"}
                  </span>
                  <b>{productRepository.formatPrice(totals.estimatedTotal)}</b>
                </p>
              </div>

              {checkoutBlocked && (
                <p className="auth-error" role="alert">
                  Remove {blockedLines.map((line) => line.product.name).join(", ")} from your cart —{" "}
                  {blockedLines.length === 1 ? "it is" : "they are"} not eligible for sale under the expiry rules.{" "}
                  <Link href="/cart">Return to cart</Link>
                </p>
              )}
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button
                className="button button-primary"
                type="submit"
                disabled={isPlacing || checkoutBlocked}
              >
                {isPlacing
                  ? "Placing order…"
                  : step === "details"
                    ? "Review order"
                    : fulfillment === "pickup"
                      ? "Confirm Free Store Pickup order"
                      : "Place cash-on-delivery order"}
              </button>
              <p className="checkout-reassure">
                {fulfillment === "pickup"
                  ? "Reserves your stock immediately and generates your Store Pickup QR Rescue Pass."
                  : "Placing an order creates a COD request. You are not charged online."}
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

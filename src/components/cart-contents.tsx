"use client";

import Link from "next/link";
import { useState } from "react";
import { useCart } from "./cart-provider";
import { ZeroWasteChef } from "./zero-waste-chef";
import { productRepository } from "@/lib/products";
import {
  calculateCartTotals,
  FREE_DELIVERY_THRESHOLD,
  SAME_SELLER_BUNDLE_THRESHOLD,
  type FulfillmentMethod,
} from "@/lib/cart";

export function CartContents() {
  const { items, uniqueCount, itemCount, updateQuantity, removeItem } = useCart();
  const [feedback, setFeedback] = useState("");
  const [fulfillment, setFulfillment] = useState<FulfillmentMethod>("cod");

  const {
    lines,
    originalTotal,
    subtotal,
    savings,
    delivery,
    estimatedTotal,
    allBundledSingleSeller,
    sellerBundles,
  } = calculateCartTotals(items, fulfillment);

  async function handleRemove(id: string, name: string) {
    await removeItem(id);
    setFeedback(`${name} removed from your cart.`);
  }

  if (!lines.length) {
    return (
      <div className="empty-state cart-empty">
        <strong>Your cart is empty</strong>
        <span>Browse discounted surplus food and add items when you find something you want.</span>
        <Link className="button button-primary" href="/search">Browse products</Link>
      </div>
    );
  }

  return (
    <>
      <div className="cart-heading">
        <div>
          <p className="eyebrow">Cart</p>
          <h2>Your order</h2>
          <span>
            {uniqueCount} {uniqueCount === 1 ? "product" : "products"} · {itemCount}{" "}
            {itemCount === 1 ? "item" : "items"}
          </span>
        </div>
        <Link className="text-link" href="/search">Continue shopping</Link>
      </div>
      {feedback && <p className="cart-feedback" role="status">{feedback}</p>}
      <div className="cart-layout">
        <div className="cart-lines">
          {lines.map(({ product, quantity }) => (
            <div className="cart-line" key={product.id}>
              <Link href={`/product/${product.id}`} className="cart-thumb-link" aria-label={`View ${product.name}`}>
                <div
                  className="cart-thumb"
                  style={product.image ? { backgroundImage: `url(${product.image})` } : undefined}
                  role="img"
                  aria-hidden="true"
                />
              </Link>
              <div className="cart-line-info">
                <strong>
                  <Link href={`/product/${product.id}`}>{product.name}</Link>
                </strong>
                {(product.seller?.name ?? product.brand) && (
                  <span>{product.seller?.name ?? product.brand}</span>
                )}
                <span className="cart-unit-price">
                  {productRepository.formatPrice(product.currentPrice)} each
                  {product.originalPrice > product.currentPrice && (
                    <del>{productRepository.formatPrice(product.originalPrice)}</del>
                  )}
                </span>
                <button
                  className="remove-cart-item"
                  type="button"
                  onClick={() => void handleRemove(product.id, product.name)}
                >
                  Remove
                </button>
              </div>
              <div className="cart-quantity" aria-label={`Quantity for ${product.name}`}>
                <button
                  type="button"
                  onClick={() => void updateQuantity(product.id, quantity - 1)}
                  disabled={quantity <= 1}
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  onClick={() => void updateQuantity(product.id, quantity + 1)}
                  disabled={quantity >= product.remainingStock}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
              <div className="cart-line-total">
                <small>Line total</small>
                <b>{productRepository.formatPrice(product.currentPrice * quantity)}</b>
              </div>
            </div>
          ))}
        </div>
        <ZeroWasteChef />
        <aside className="order-summary" aria-label="Order summary">
          <h2>Order summary</h2>
          <div className="fulfillment-toggle" role="group" aria-label="Fulfillment mode preview">
            <button
              type="button"
              className={fulfillment === "pickup" ? "fulfillment-btn active" : "fulfillment-btn"}
              onClick={() => setFulfillment("pickup")}
            >
              🏪 Store Pickup (৳0)
            </button>
            <button
              type="button"
              className={fulfillment === "cod" ? "fulfillment-btn active" : "fulfillment-btn"}
              onClick={() => setFulfillment("cod")}
            >
              🚚 Courier COD
            </button>
          </div>
          <p><span>Original total</span><b>{productRepository.formatPrice(originalTotal)}</b></p>
          <p><span>Subtotal</span><b>{productRepository.formatPrice(subtotal)}</b></p>
          {savings > 0 && (
            <p className="savings-row">
              <span>You save</span>
              <b>{productRepository.formatPrice(savings)}</b>
            </p>
          )}
          <p>
            <span>{fulfillment === "pickup" ? "Store pickup fee" : "Estimated delivery"}</span>
            <b>{delivery === 0 ? "Free (৳0)" : productRepository.formatPrice(delivery)}</b>
          </p>
          {fulfillment === "cod" && allBundledSingleSeller && (
            <small className="delivery-note bundle-unlocked">
              ✓ Same-seller bundle unlocked (3+ items or ৳{SAME_SELLER_BUNDLE_THRESHOLD}+) — free bundled delivery!
            </small>
          )}
          {fulfillment === "cod" && !allBundledSingleSeller && sellerBundles.length === 1 && subtotal < FREE_DELIVERY_THRESHOLD && (
            <small className="delivery-note">
              Bundle tip: add {productRepository.formatPrice(sellerBundles[0]!.amountToFreeBundle)} more (or {Math.max(1, 3 - sellerBundles[0]!.itemCount)} more item) from <b>{sellerBundles[0]!.sellerName}</b> for free bundled COD — or pick <b>Free Store Pickup (৳0)</b>!
            </small>
          )}
          {fulfillment === "cod" && sellerBundles.length > 1 && subtotal < FREE_DELIVERY_THRESHOLD && (
            <small className="delivery-note">
              Add {productRepository.formatPrice(FREE_DELIVERY_THRESHOLD - subtotal)} more for free multi-seller courier, or choose Free Store Pickup (৳0) at checkout.
            </small>
          )}
          <hr />
          <p className="summary-total">
            <span>Estimated total</span>
            <b>{productRepository.formatPrice(estimatedTotal)}</b>
          </p>
          <p className="cart-cod-note">
            {fulfillment === "pickup"
              ? "Collect directly from the verified shop with a QR Rescue Pass — pay cash at pickup."
              : "Payment is cash on delivery — you pay when the order arrives."}
          </p>
          <Link
            className="button button-primary"
            href={fulfillment === "pickup" ? "/checkout?mode=pickup" : "/checkout"}
          >
            Continue to checkout
          </Link>
        </aside>
      </div>
    </>
  );
}

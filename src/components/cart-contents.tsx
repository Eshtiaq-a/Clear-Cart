"use client";

import Link from "next/link";
import { useState } from "react";
import { useCart } from "./cart-provider";
import { productRepository } from "@/lib/products";
import { calculateCartTotals, FREE_DELIVERY_THRESHOLD } from "@/lib/cart";

export function CartContents() {
  const { items, uniqueCount, itemCount, updateQuantity, removeItem } = useCart();
  const [feedback, setFeedback] = useState("");

  const { lines, originalTotal, subtotal, savings, delivery, estimatedTotal } = calculateCartTotals(items);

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
        <aside className="order-summary" aria-label="Order summary">
          <h2>Order summary</h2>
          <p><span>Original total</span><b>{productRepository.formatPrice(originalTotal)}</b></p>
          <p><span>Subtotal</span><b>{productRepository.formatPrice(subtotal)}</b></p>
          {savings > 0 && (
            <p className="savings-row">
              <span>You save</span>
              <b>{productRepository.formatPrice(savings)}</b>
            </p>
          )}
          <p>
            <span>Estimated delivery</span>
            <b>{delivery === 0 ? "Free" : productRepository.formatPrice(delivery)}</b>
          </p>
          {subtotal > 0 && subtotal < FREE_DELIVERY_THRESHOLD && (
            <small className="delivery-note">
              Add {productRepository.formatPrice(FREE_DELIVERY_THRESHOLD - subtotal)} more for free estimated delivery.
            </small>
          )}
          <hr />
          <p className="summary-total">
            <span>Estimated total</span>
            <b>{productRepository.formatPrice(estimatedTotal)}</b>
          </p>
          <p className="cart-cod-note">Payment is cash on delivery — you pay when the order arrives.</p>
          <Link className="button button-primary" href="/checkout">
            Continue to checkout
          </Link>
        </aside>
      </div>
    </>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Product } from "@/data/products";
import type { PriceFairnessResult } from "@/lib/ai/price-fairness";
import { productRepository } from "@/lib/products";
import { getWishlist, recordRecentlyViewed, setWishlist } from "@/lib/demo-commerce";
import { trackProductEvent } from "@/lib/product-analytics";
import { useCart } from "./cart-provider";
import { Badge, Icon } from "./ui";
import { ExpiryCountdown } from "./expiry-countdown";
import { ExpiryTransparencyPanel } from "./expiry-transparency-panel";
import { FollowSellerButton } from "./follow-seller-button";
import { PriceFairnessPanel } from "./price-fairness-panel";
import { ProductReviews } from "./product-reviews";
import { ProductCard, SectionHeading } from "./marketplace";
import { ProductGallery } from "./product-gallery";
import { ProductBreadcrumbs } from "./product-breadcrumbs";
import { ProductSpecifications } from "./product-specifications";
import { RecentlyViewed } from "./recently-viewed";
import { EstimatedCo2Impact } from "./verified-co2-impact";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";
import { computeSuggestedPrice } from "@/lib/pricing";
import { formatStockAvailability, normalizeStockUnit } from "@/lib/stock-unit";

export function ProductDetail({
  product,
  related = [],
  initialFairness = null,
}: {
  product: Product;
  related?: readonly Product[];
  initialFairness?: PriceFairnessResult | null;
}) {
  const router = useRouter();
  const { addItem, cartError } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [saved, setSaved] = useState(() => getWishlist().includes(product.id));
  const [added, setAdded] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isBuying, setIsBuying] = useState(false);
  const [fairness, setFairness] = useState<PriceFairnessResult | null>(initialFairness);

  useEffect(() => {
    recordRecentlyViewed(product.id);
    void trackProductEvent(product.id, "view");
  }, [product.id]);

  useEffect(() => {
    let active = true;
    async function loadFairness() {
      try {
        const response = await fetch("/api/ai/price-fairness", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: product.name,
            category: product.category,
            original_price: product.originalPrice,
            discounted_price: product.currentPrice,
            expiry_date: product.expiry_date ?? product.expiryDate ?? null,
            demand_level: product.demand_level ?? "medium",
            stock: product.remainingStock,
            price_floor: product.price_floor ?? 0,
          }),
        });
        if (!response.ok) return;
        const body = await response.json() as PriceFairnessResult;
        if (active) setFairness(body);
      } catch (caughtError) {
        console.warn("Product fairness check skipped:", caughtError);
      }
    }
    loadFairness();
    return () => {
      active = false;
    };
  }, [product]);

  useEffect(() => {
    const syncWishlist = () => setSaved(getWishlist().includes(product.id));
    window.addEventListener("lastcall-wishlist-updated", syncWishlist);
    window.addEventListener("storage", syncWishlist);
    return () => {
      window.removeEventListener("lastcall-wishlist-updated", syncWishlist);
      window.removeEventListener("storage", syncWishlist);
    };
  }, [product.id]);

  const maxQuantity = product.remainingStock;
  const savings = productRepository.calculateSavings(product);
  const discountPercentage = productRepository.calculateDiscountPercentage(product);
  const expiryValue = product.expiry_date ?? product.expiryDate ?? null;
  const transparency = assessExpiryTransparency({
    category: product.category,
    expiry_date: expiryValue,
    date_type: product.date_type ?? null,
    storage_instructions: product.storage_instructions ?? null,
    product_condition: product.product_condition ?? null,
    manufacturing_date: product.manufacturing_date ?? null,
    batch_code: product.batch_code ?? null,
  });
  const pricing = computeSuggestedPrice({
    original_price: product.originalPrice,
    expiry_date: expiryValue,
    demand_level: product.demand_level ?? "medium",
    stock: product.remainingStock,
    price_floor: product.price_floor ?? 0,
    category: product.category,
  });
  const unavailable = !transparency.isPurchasable || product.status === "sold-out" || maxQuantity <= 0;
  const stockUnit = normalizeStockUnit(product.stock_unit ?? product.stockUnit);
  const availability = !transparency.isPurchasable
    ? (transparency.status === "expired" ? "Expired — unavailable" : "Unavailable")
    : formatStockAvailability(maxQuantity, stockUnit, product.status);

  function toggleWishlist() {
    const wishlist = getWishlist();
    const next = saved
      ? wishlist.filter((id) => id !== product.id)
      : [...new Set([...wishlist, product.id])];
    setWishlist(next);
    setSaved(!saved);
  }

  async function handleAddToCart() {
    if (product.status === "sold-out" || maxQuantity < 1 || isAdding || isBuying) return;
    setIsAdding(true);
    const result = await addItem(product, quantity);
    if (result.ok) {
      setAdded(true);
    } else if (!result.ok && result.unauthorized) {
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      router.push(`/login?next=${next}`);
    }
    window.setTimeout(() => setIsAdding(false), 350);
  }

  async function handleBuyNow() {
    if (product.status === "sold-out" || maxQuantity < 1 || isAdding || isBuying) return;
    setIsBuying(true);
    const result = await addItem(product, quantity);
    if (result.ok) {
      router.push("/checkout");
      return;
    }
    setIsBuying(false);
    if (!result.ok && result.unauthorized) {
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      router.push(`/login?next=${next}`);
    }
  }

  function updateQuantity(value: number) {
    setQuantity(Math.max(1, Math.min(maxQuantity, value)));
    setAdded(false);
  }

  return (
    <>
      <section className="container product-detail">
        <div className="detail-media">
          <ProductGallery product={product} />
          <div className="detail-media-insights">
            <EstimatedCo2Impact
              category={product.category}
              quantity={stockUnit === "kg" ? Math.min(quantity, maxQuantity) : quantity}
              stockUnit={stockUnit}
              productName={product.name}
            />
            {fairness ? (
              <PriceFairnessPanel fairness={fairness} formatCurrency={productRepository.formatPrice} />
            ) : (
              <details className="pricing-explanation">
                <summary>AI pricing reasons</summary>
                {pricing.blocked ? (
                  <p>{pricing.blockedReason}</p>
                ) : (
                  <>
                    <small className="pricing-estimate-label">Estimate — not a guarantee</small>
                    <ul>
                      {pricing.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  </>
                )}
              </details>
            )}
          </div>
        </div>
        <div className="detail-copy">
          <ProductBreadcrumbs product={product} />
          <p className="eyebrow">{product.category}</p>
          <h1>{product.name}</h1>
          <div className="seller-line">
            <span className="seller-avatar">{(product.seller?.name ?? product.brand).slice(0, 2).toUpperCase()}</span>
            <span>
              <small>Sold by</small>
              <strong>{product.seller?.name ?? product.brand}</strong>
              {product.seller?.location && <small>{product.seller.location}</small>}
            </span>
            {product.seller?.verified && <Badge tone="mint">Reviewed seller</Badge>}
          </div>
          <FollowSellerButton sellerId={product.sellerId} />

          <div className="detail-price">
            <strong>{productRepository.formatPrice(product.currentPrice)}</strong>
            {product.originalPrice > product.currentPrice ? (
              <span className="original-price">{productRepository.formatPrice(product.originalPrice)}</span>
            ) : null}
            {discountPercentage > 0 ? <Badge tone="coral">{discountPercentage}% off</Badge> : null}
            {savings > 0 ? <Badge tone="mint">Save {productRepository.formatPrice(savings)}</Badge> : null}
          </div>

          <div className="detail-facts">
            <span className="detail-expiry">
              {expiryValue || transparency.missingExpiry ? (
                <ExpiryCountdown
                  expiryDate={expiryValue}
                  dateType={product.date_type}
                  category={product.category}
                />
              ) : (
                <span>No dated label provided</span>
              )}
            </span>
            <span className={product.status === "sold-out" || maxQuantity <= (stockUnit === "kg" ? 2 : 5) ? "stock-urgent" : ""}>
              <Icon name="bag" size={17} /> {availability}
            </span>
          </div>

          <p className="detail-description">{product.description}</p>

          {product.highlights?.length ? (
            <ul className="product-highlights" aria-label="Product highlights">
              {product.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
            </ul>
          ) : null}

          {!unavailable ? (
            <>
              <div className="purchase-row">
                <div className="quantity-control" aria-label="Quantity selector">
                  <button type="button" onClick={() => updateQuantity(quantity - 1)} disabled={quantity <= 1 || isBuying} aria-label="Decrease quantity">−</button>
                  <output aria-live="polite">{quantity}</output>
                  <button type="button" onClick={() => updateQuantity(quantity + 1)} disabled={quantity >= maxQuantity || isBuying} aria-label="Increase quantity">+</button>
                </div>
                <button className="button button-primary detail-add" type="button" onClick={handleAddToCart} disabled={isAdding || isBuying}>{added ? "Added to cart" : "Add to cart"} <Icon name="bag" size={17} /></button>
                <button className={saved ? "detail-wishlist active" : "detail-wishlist"} type="button" onClick={toggleWishlist} aria-label={saved ? "Remove from wishlist" : "Add to wishlist"} aria-pressed={saved}><Icon name="heart" size={19} /></button>
              </div>
              <button
                className="button button-secondary detail-buy-now"
                type="button"
                onClick={() => void handleBuyNow()}
                disabled={isAdding || isBuying}
              >
                {isBuying ? "Going to checkout…" : "Buy now"}
              </button>
            </>
          ) : (
            <div className="sold-out-actions">
              <button className="button button-secondary" type="button" disabled>
                {!transparency.isPurchasable ? "Expired — unavailable" : "Sold out"}
              </button>
              <button className={saved ? "detail-wishlist active" : "detail-wishlist"} type="button" onClick={toggleWishlist} aria-label={saved ? "Remove from wishlist" : "Add to wishlist"} aria-pressed={saved}><Icon name="heart" size={19} /></button>
            </div>
          )}

          {added && (
            <p className="cart-confirmation" role="status">
              Added to cart. <Link href="/cart">View cart</Link> · <Link href="/checkout">Checkout</Link>
            </p>
          )}
          {cartError && <p className="auth-error" role="alert">{cartError}</p>}
          <p className="delivery-note">
            Cash on delivery. Address and delivery notes are confirmed at checkout.
          </p>
        </div>
      </section>

      <div className="container">
        <ExpiryTransparencyPanel
          category={product.category}
          expiryDate={expiryValue}
          dateType={product.date_type}
          storageInstructions={product.storage_instructions}
          productCondition={product.product_condition}
          manufacturingDate={product.manufacturing_date}
          batchCode={product.batch_code}
        />
      </div>
      <div className="container"><ProductSpecifications product={product} /></div>
      <div className="container"><ProductReviews productId={product.id} /></div>

      {related.length > 0 && (
        <section className="container related-products">
          <SectionHeading eyebrow="You might also like" title="Similar products" action="View all" href="/search" />
          <div className="product-grid">{related.map((item) => <ProductCard key={item.id} product={item} />)}</div>
        </section>
      )}
      <RecentlyViewed currentId={product.id} />
    </>
  );
}

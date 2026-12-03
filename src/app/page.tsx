"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Icon } from "@/components/ui";
import {
  CategoryRail,
  FlashDeals,
  ProductCard,
  SectionHeading,
  SellerCta,
  SiteFooter,
  SiteHeader,
  TrustBar,
} from "@/components/marketplace";
import type { Product } from "@/data/products";
import {
  computeCatalogImpact,
  formatCo2eKg,
  formatImpactMoney,
  formatWasteKg,
} from "@/lib/impact";

export default function Home() {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProducts() {
      try {
        const response = await fetch("/api/products");
        if (!response.ok) {
          throw new Error("Unable to load products");
        }
        const data = await response.json() as Product[];
        if (active) setProducts(data);
      } catch (caughtError) {
        console.error("Homepage products fetch error:", caughtError);
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to load products",
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadProducts();
    return () => {
      active = false;
    };
  }, []);

  const featuredProducts = products.slice(0, 4);
  const flashProducts = products;
  const catalogImpact = computeCatalogImpact(
    products.map((product) => ({
      remainingStock: product.remainingStock,
      originalPrice: product.originalPrice,
      currentPrice: product.currentPrice,
      category: product.category,
      expiryDate: product.expiry_date ?? product.expiryDate ?? null,
    })),
  );

  return (
    <main>
      <SiteHeader />
      <section className="hero">
        <div className="hero-content">
          <Badge tone="mint"><Icon name="leaf" size={15} /> Better for your budget. Better for the planet.</Badge>
          <h1>Good products<br /><em>deserve a last call.</em></h1>
          <p>Discover thoughtfully priced surplus and near-expiry products before they go to waste. Quality finds, fair prices, a lighter footprint.</p>
          <form className="hero-search" action="/search">
            <Icon name="search" size={20} />
            <input name="q" placeholder="What are you looking for today?" aria-label="Search the Clear Cart marketplace" />
            <button type="submit">Search</button>
          </form>
          <div className="hero-actions"><Link className="button button-primary" href="/search">Explore fresh finds <Icon name="arrow" size={17} /></Link><Link className="text-link light" href="/account/impact">See your impact <Icon name="arrow" size={16} /></Link></div>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-sticker"><Icon name="leaf" size={22} /> rescued<br />not wasted</div><div className="hero-product"><div className="product-glow" /><span>−40%</span><strong>daily<br />essentials</strong></div></div>
      </section>
      <TrustBar />
      <section className="category-section container"><SectionHeading eyebrow="Browse with purpose" title="Find your next good thing" action="View all categories" /><CategoryRail /></section>
      <section className="products-section container">
        <SectionHeading eyebrow="Handpicked savings" title="Featured discounts" action="See all products" />
        {isLoading ? (
          <div className="empty-state"><strong>Loading products...</strong></div>
        ) : error ? (
          <div className="empty-state" role="alert"><strong>Products unavailable</strong><span>{error}</span></div>
        ) : featuredProducts.length ? (
          <div className="product-grid">{featuredProducts.map((product) => <ProductCard key={product.id} product={product} />)}</div>
        ) : (
          <div className="empty-state"><strong>No products found</strong><span>Check back soon for new fresh finds.</span></div>
        )}
      </section>
      <FlashDeals products={flashProducts} />
      <section className="impact-section container">
        <div>
          <Badge tone="mint"><Icon name="leaf" size={15} /> The Clear Cart impact</Badge>
          <h2>Small choices.<br /><em>Real impact.</em></h2>
          <p>Every purchase keeps great products in use and helps sellers recover value. Your basket makes a difference.</p>
          <Link className="text-link" href="/account/impact">See your impact <Icon name="arrow" size={16} /></Link>
        </div>
        <div className="impact-stats">
          <div>
            <strong>{catalogImpact.itemsRescued.toLocaleString("en-BD")}</strong>
            <span>units listed to rescue</span>
          </div>
          <div>
            <strong>{formatImpactMoney(catalogImpact.moneySaved)}</strong>
            <span>potential shopper savings</span>
          </div>
          <div>
            <strong>{formatWasteKg(catalogImpact.wasteKg)}</strong>
            <span>near-expiry waste at stake</span>
          </div>
          <div>
            <strong>{formatCo2eKg(catalogImpact.co2eKg)}</strong>
            <span>FAO-verified CO₂e at stake</span>
          </div>
        </div>
      </section>
      <SellerCta />
      <SiteFooter />
    </main>
  );
}

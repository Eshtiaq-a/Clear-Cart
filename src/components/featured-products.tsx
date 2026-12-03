"use client";

import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/data/products";
import { ProductCard } from "@/components/marketplace";
import { isPublicCatalogProduct } from "@/lib/public-catalog-guards";

function FeaturedSkeleton() {
  return (
    <div className="product-grid" aria-busy="true" aria-label="Loading featured products">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="product-card-skeleton" />
      ))}
    </div>
  );
}

export function FeaturedProducts({
  initialProducts,
  initialError = "",
}: {
  initialProducts: Product[];
  /** Hard failure with no products to show. Soft fallback notices are not surfaced. */
  initialError?: string;
}) {
  const [products, setProducts] = useState(
    () => initialProducts.filter((product) => isPublicCatalogProduct(product)).slice(0, 4),
  );
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);

  async function retry() {
    setLoading(true);
    setError("");
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 10_000);
      const response = await fetch("/api/products", {
        signal: controller.signal,
        cache: "no-store",
      });
      window.clearTimeout(timer);
      if (!response.ok) {
        throw new Error("Unable to load products right now.");
      }
      const data = await response.json();
      if (!Array.isArray(data)) {
        throw new Error("Unexpected product response.");
      }
      const next = (data as Product[])
        .filter((product) => isPublicCatalogProduct(product))
        .slice(0, 4);
      setProducts(next);
    } catch (caught) {
      console.error("Featured products retry failed:", caught);
      setError(
        caught instanceof Error && caught.name === "AbortError"
          ? "The request timed out. Please try again."
          : "Unable to load featured products right now.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <FeaturedSkeleton />;
  }

  if (error && products.length === 0) {
    return (
      <div className="empty-state" role="alert">
        <strong>Featured products unavailable</strong>
        <span>{error}</span>
        <button className="button button-secondary" type="button" onClick={() => void retry()}>
          Retry
        </button>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="empty-state">
        <strong>No featured products yet</strong>
        <span>There are no public deals to show right now. Browse the full catalog instead.</span>
        <Link className="button button-secondary" href="/search">
          Browse all products
        </Link>
      </div>
    );
  }

  return (
    <div className="product-grid">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

export function FeaturedProductsSkeleton() {
  return <FeaturedSkeleton />;
}

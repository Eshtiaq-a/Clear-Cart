"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MarketplaceShell, PageIntro, ProductGrid } from "@/components/page-shell";
import { categoryNameFromSlug, marketplaceCategories } from "@/data/categories";
import type { Product } from "@/data/products";

export function CategoryProducts({
  category,
  initialProducts,
}: {
  category: string;
  initialProducts?: readonly Product[];
}) {
  const name = categoryNameFromSlug(category);
  const [products, setProducts] = useState<Product[]>(() => (initialProducts ? [...initialProducts] : []));
  const [isLoading, setIsLoading] = useState(!initialProducts);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialProducts) {
      setProducts([...initialProducts]);
      setIsLoading(false);
      return;
    }
    let active = true;

    async function loadProducts() {
      try {
        const url = name === "All Deals"
          ? "/api/products"
          : `/api/products?category=${encodeURIComponent(name)}`;
        const response = await fetch(url);
        if (!response.ok) throw new Error("Unable to load products");
        const data = await response.json() as Product[];
        if (active) setProducts(data);
      } catch (caughtError) {
        console.error("Category products fetch error:", caughtError);
        if (active) {
          setError(caughtError instanceof Error ? caughtError.message : "Unable to load products");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadProducts();
    return () => {
      active = false;
    };
  }, [name]);

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <nav className="breadcrumb-row" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/search">Shop</Link>
          <span aria-hidden="true">/</span>
          <span>{name}</span>
        </nav>
        <PageIntro
          eyebrow="Category"
          title={name}
          description={`Discounted surplus ${name.toLowerCase()} from approved sellers. Check expiry and stock before you buy.`}
        />
        <div className="listing-category-scroll category-page-links" aria-label="Product categories">
          {marketplaceCategories.map((item) => (
            <Link
              className={item.name === name ? "listing-category active" : "listing-category"}
              href={item.slug === "all" ? "/search" : `/category/${item.slug}`}
              key={item.name}
            >
              {item.name}
            </Link>
          ))}
        </div>
        {isLoading ? (
          <div className="empty-state"><strong>Loading products…</strong></div>
        ) : error ? (
          <div className="empty-state" role="alert"><strong>Products unavailable</strong><span>{error}</span></div>
        ) : products.length === 0 ? (
          <div className="empty-state">
            <strong>No products in this category yet</strong>
            <span>Check back soon or browse the full marketplace.</span>
            <Link className="button button-primary" href="/search">Browse all deals</Link>
          </div>
        ) : (
          <>
            <p className="listing-count"><strong>{products.length}</strong> {products.length === 1 ? "product" : "products"}</p>
            <ProductGrid products={products} />
          </>
        )}
      </section>
    </MarketplaceShell>
  );
}

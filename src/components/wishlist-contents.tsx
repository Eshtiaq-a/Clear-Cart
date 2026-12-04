"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getWishlist, setWishlist } from "@/lib/demo-commerce";
import type { Product } from "@/data/products";
import { ProductCard } from "./marketplace";

export function WishlistContents() {
  const [ids, setIds] = useState<string[]>(getWishlist);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const syncWishlist = () => setIds(getWishlist());
    window.addEventListener("lastcall-wishlist-updated", syncWishlist);
    window.addEventListener("storage", syncWishlist);
    return () => {
      window.removeEventListener("lastcall-wishlist-updated", syncWishlist);
      window.removeEventListener("storage", syncWishlist);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProducts() {
      if (!ids.length) {
        if (active) {
          setProducts([]);
          setIsLoading(false);
          setError("");
        }
        return;
      }

      setIsLoading(true);
      try {
        const response = await fetch("/api/products");
        if (!response.ok) throw new Error("Unable to load wishlist products");
        const catalog = await response.json() as Product[];
        const byId = new Map(catalog.map((product) => [product.id, product]));

        const missing = ids.filter((id) => !byId.has(id));
        await Promise.all(
          missing.map(async (id) => {
            try {
              const detail = await fetch(`/api/products/${id}`);
              if (!detail.ok) return;
              const product = await detail.json() as Product;
              byId.set(product.id, product);
            } catch {
              // Skip unresolved ids.
            }
          }),
        );

        if (!active) return;
        setProducts(ids.flatMap((id) => {
          const product = byId.get(id);
          return product ? [product] : [];
        }));
        setError("");
      } catch (caughtError) {
        console.error("Wishlist catalog load error:", caughtError);
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to load wishlist",
          );
          setProducts([]);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadProducts();
    return () => {
      active = false;
    };
  }, [ids]);

  function clearWishlist() {
    setWishlist([]);
    setIds([]);
  }

  function removeProduct(id: string) {
    const next = ids.filter((item) => item !== id);
    setWishlist(next);
    setIds(next);
  }

  if (isLoading) {
    return <div className="empty-state"><strong>Loading saved products…</strong></div>;
  }

  if (error) {
    return <div className="empty-state" role="alert"><strong>Saved products unavailable</strong><span>{error}</span></div>;
  }

  if (!products.length) {
    return (
      <div className="empty-state">
        <strong>No saved products yet</strong>
        <span>Tap the heart on a product card to save it here.</span>
        <Link className="button button-primary" href="/search">Browse products</Link>
      </div>
    );
  }

  return (
    <>
      <button className="clear-wishlist" type="button" onClick={clearWishlist}>Clear wishlist</button>
      <div className="product-grid">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onWishlistChange={(saved) => {
              if (!saved) removeProduct(product.id);
            }}
          />
        ))}
      </div>
    </>
  );
}

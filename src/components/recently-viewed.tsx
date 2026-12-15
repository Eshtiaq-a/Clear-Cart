"use client";

import { useEffect, useState } from "react";
import { getRecentlyViewed } from "@/lib/demo-commerce";
import type { Product } from "@/data/products";
import { ProductCard, SectionHeading } from "./marketplace";

export function RecentlyViewed({ currentId }: { currentId: string }) {
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    let active = true;
    const ids = getRecentlyViewed().filter((id) => id !== currentId).slice(0, 4);
    if (!ids.length) {
      const timer = window.setTimeout(() => setProducts([]), 0);
      return () => window.clearTimeout(timer);
    }

    async function load() {
      try {
        const response = await fetch("/api/products");
        if (!response.ok) return;
        const catalog = await response.json() as Product[];
        const byId = new Map(catalog.map((product) => [product.id, product]));

        await Promise.all(
          ids.filter((id) => !byId.has(id)).map(async (id) => {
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
          if (!product || product.status === "sold-out" || product.remainingStock <= 0) return [];
          return [product];
        }));
      } catch (error) {
        console.error("Recently viewed load error:", error);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [currentId]);

  if (!products.length) return null;

  return (
    <section className="container recently-viewed">
      <SectionHeading eyebrow="Your browsing" title="Recently viewed" action="View all" href="/search" />
      <div className="product-grid">
        {products.map((product) => <ProductCard key={product.id} product={product} />)}
      </div>
    </section>
  );
}

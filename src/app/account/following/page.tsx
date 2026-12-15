"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HorizontalProductCarousel } from "@/components/horizontal-product-carousel";
import { MarketplaceShell } from "@/components/page-shell";
import type { Product } from "@/data/products";

export default function FollowingPage() {
  const [available, setAvailable] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [products, setProducts] = useState<Product[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/retention/home");
        const body = await response.json().catch(() => null);
        if (cancelled || !body) return;
        setSignedIn(Boolean(body.signedIn));
        setAvailable(Boolean(body.followingAvailable));
        setProducts(body.following || []);
      } catch (error) {
        console.warn("Following feed skipped:", error);
        if (!cancelled) {
          setAvailable(false);
          setProducts([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <p className="eyebrow">Following</p>
        <h1>New from sellers you follow</h1>
        <p>This feed stays in the app. Clear Cart does not send email or SMS for new listings.</p>
        <p><Link href="/account">Back to account</Link></p>
        {products === null ? <p>Loading…</p> : null}
        {products && !signedIn ? <p><Link href="/login">Sign in</Link> to see sellers you follow.</p> : null}
        {products && signedIn && !available ? <p>Seller follows are not available until the latest database migration is applied.</p> : null}
        {products && signedIn && available && products.length === 0 ? <p>You are not following any sellers yet. Use Follow on a product page.</p> : null}
        {products && products.length > 0 ? (
          <HorizontalProductCarousel
            eyebrow="In stock"
            title="Sellable listings"
            note="Sold-out and expired items are left out."
            products={products}
          />
        ) : null}
      </section>
    </MarketplaceShell>
  );
}

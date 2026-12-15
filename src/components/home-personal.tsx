"use client";

import { useEffect, useState } from "react";
import { HorizontalProductCarousel } from "@/components/horizontal-product-carousel";
import type { Product } from "@/data/products";

type Payload = {
  signedIn: boolean;
  forYou: Product[];
  recentlyViewed: Product[];
  buyAgain: Product[];
  following: Product[];
  followingAvailable: boolean;
};

export function HomePersonalRails() {
  const [data, setData] = useState<Payload | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/retention/home");
        if (!response.ok) return;
        const body = await response.json() as Payload;
        if (!cancelled) setData(body);
      } catch (error) {
        console.warn("Personal homepage rails skipped:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data?.signedIn) return null;

  return (
    <>
      {data.forYou.length > 0 && (
        <section className="products-section container">
          <HorizontalProductCarousel
            eyebrow="For you"
            title="From categories you actually looked at"
            note="Ordered by categories you bought, then categories you viewed. This is a count, not a model prediction."
            products={data.forYou}
          />
        </section>
      )}
      {data.recentlyViewed.length > 0 && (
        <section className="products-section container">
          <HorizontalProductCarousel
            eyebrow="Recently viewed"
            title="Pick up where you left off"
            note="Sellable listings you opened while signed in. Expired or sold-out items are left out."
            products={data.recentlyViewed}
          />
        </section>
      )}
      {data.buyAgain.length > 0 && (
        <section className="products-section container">
          <HorizontalProductCarousel
            eyebrow="Buy again"
            title="Still available from your orders"
            note="Products from confirmed or delivered orders that are still sellable."
            products={data.buyAgain}
          />
        </section>
      )}
      {data.followingAvailable && data.following.length > 0 && (
        <section className="products-section container">
          <HorizontalProductCarousel
            eyebrow="Following"
            title="New from sellers you follow"
            note="In-app only. Clear Cart does not email or text you about these listings."
            href="/account/following"
            action="See followed sellers"
            products={data.following}
          />
        </section>
      )}
    </>
  );
}

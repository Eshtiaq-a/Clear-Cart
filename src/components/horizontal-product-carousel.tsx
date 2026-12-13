"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Product } from "@/data/products";
import { ProductCard } from "@/components/marketplace";
import { Icon } from "@/components/ui";

export function HorizontalProductCarousel({
  products,
  eyebrow,
  title,
  note,
  action,
  href = "/search",
  emptyTitle = "No products yet",
  emptyMessage = "Check back soon for new deals.",
}: {
  products: readonly Product[];
  eyebrow: string;
  title: string;
  note?: string;
  action?: string;
  href?: string;
  emptyTitle?: string;
  emptyMessage?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateButtons = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setCanScrollLeft(track.scrollLeft > 2);
    setCanScrollRight(track.scrollLeft + track.clientWidth < track.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    updateButtons();
    const frame = window.requestAnimationFrame(updateButtons);
    track.addEventListener("scroll", updateButtons, { passive: true });
    window.addEventListener("resize", updateButtons);

    return () => {
      window.cancelAnimationFrame(frame);
      track.removeEventListener("scroll", updateButtons);
      window.removeEventListener("resize", updateButtons);
    };
  }, [updateButtons, products.length]);

  function scrollByCards(direction: 1 | -1) {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>("[data-carousel-card]");
    const gap = 18;
    const width = (card?.getBoundingClientRect().width ?? 280) + gap;
    track.scrollBy({ left: direction * width * 3, behavior: "auto" });
    updateButtons();
  }

  if (products.length === 0) {
    return (
      <div className="horizontal-carousel">
        <div className="horizontal-carousel-header">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2>{title}</h2>
          </div>
        </div>
        <div className="empty-state">
          <strong>{emptyTitle}</strong>
          <span>{emptyMessage}</span>
          <Link className="button button-secondary" href={href}>
            Browse all products
          </Link>
        </div>
      </div>
    );
  }

  return (
    <section className="horizontal-carousel" aria-label={title}>
      <div className="horizontal-carousel-header">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
          {note ? <p className="carousel-note">{note}</p> : null}
        </div>
        <div className="horizontal-carousel-actions">
          {action && (
            <Link className="text-link" href={href}>
              {action} <Icon name="arrow" size={16} />
            </Link>
          )}
          <div className="carousel-controls">
            <button
              type="button"
              aria-label="Scroll products left"
              disabled={!canScrollLeft}
              onClick={() => scrollByCards(-1)}
            >
              <Icon name="chevron-left" size={20} />
            </button>
            <button
              type="button"
              aria-label="Scroll products right"
              disabled={!canScrollRight}
              onClick={() => scrollByCards(1)}
            >
              <Icon name="chevron-right" size={20} />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={trackRef}
        className="horizontal-product-track"
        onScroll={updateButtons}
        tabIndex={0}
        role="region"
        aria-label={`${title} product list`}
      >
        {products.map((product) => (
          <div className="horizontal-product-card" data-carousel-card key={product.id}>
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function HorizontalProductCarouselSkeleton({
  eyebrow = "Available now",
  title = "All products",
}: {
  eyebrow?: string;
  title?: string;
}) {
  return (
    <div className="horizontal-carousel" aria-busy="true" aria-label="Loading products">
      <div className="horizontal-carousel-header">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="horizontal-product-track">
        {Array.from({ length: 4 }).map((_, index) => (
          <div className="horizontal-product-card" key={index}>
            <div className="product-card-skeleton" />
          </div>
        ))}
      </div>
    </div>
  );
}
import Link from "next/link";
import { Suspense } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { Badge, Icon } from "@/components/ui";
import {
  CategoryRail,
  SectionHeading,
  SellerCta,
  SiteFooter,
  SiteHeader,
  TrustBar,
} from "@/components/marketplace";
import {
  HorizontalProductCarousel,
  HorizontalProductCarouselSkeleton,
} from "@/components/horizontal-product-carousel";
import {
  HomeImpactStats,
  HomeImpactStatsSkeleton,
} from "@/components/home-impact-stats";
import { EndingSoonLabel } from "@/components/ending-soon-label";
import { HomePersonalRails } from "@/components/home-personal";
import { SmartBasketTriggerButton } from "@/components/smart-basket-trigger";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { getCachedPlatformImpact, getCachedPublicCatalog } from "@/lib/cached-marketplace";
import { selectEndingSoon } from "@/lib/ending-soon";
import { isPublicCatalogProduct } from "@/lib/public-catalog-guards";
import type { Product } from "@/data/products";

const categoryRank: Record<string, number> = {
  "Groceries & Food": 0,
  "Fashion & Clothing": 1,
  Shoes: 2,
};

function productRank(product: { category: string }) {
  return categoryRank[product.category] ?? 99;
}

function daysUntilExpiry(expiryDate?: string | null) {
  if (!expiryDate) return Number.POSITIVE_INFINITY;
  const expiry = new Date(`${expiryDate}T23:59:59.000Z`);
  const now = new Date();
  return Math.floor((expiry.getTime() - now.getTime()) / 86_400_000);
}

function isLowStock(product: Product) {
  const threshold = product.stockUnit === "kg" ? 2 : 5;
  return product.remainingStock <= threshold;
}

function isSpotlightProduct(product: Product) {
  if (product.status === "sold-out" || product.remainingStock <= 0) return false;
  if (product.name.toLowerCase().includes("smoke test")) return false;
  return true;
}

function buildHomeSections(products: Product[]) {
  const available = products.filter(isSpotlightProduct);

  const newlyAdded = [...available]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 12);

  const goingOutFast = [...available]
    .map((product) => {
      const days = daysUntilExpiry(product.expiryDate);
      return {
        product,
        days,
        isFood: product.category === "Groceries & Food",
        lowStock: isLowStock(product),
        highDemand: product.demand_level === "high",
      };
    })
    .filter(
      ({ days, isFood, lowStock, highDemand }) =>
        (isFood && Number.isFinite(days) && days <= 14) ||
        lowStock ||
        highDemand,
    )
    .sort((a, b) => {
      if (a.isFood !== b.isFood) return a.isFood ? -1 : 1;
      const aDays = Number.isFinite(a.days) ? a.days : 9999;
      const bDays = Number.isFinite(b.days) ? b.days : 9999;
      if (aDays !== bDays) return aDays - bDays;
      if (a.lowStock !== b.lowStock) return a.lowStock ? -1 : 1;
      return a.product.remainingStock - b.product.remainingStock;
    })
    .slice(0, 12)
    .map(({ product }) => product);

  const allProducts = [...available].sort((a, b) => {
    const rankDifference = productRank(a) - productRank(b);
    if (rankDifference !== 0) return rankDifference;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return { newlyAdded, goingOutFast, allProducts };
}

async function HomeCatalogSections() {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.catalog);

  let products: Awaited<ReturnType<typeof getCachedPublicCatalog>>["products"] = [];

  try {
    const catalog = await getCachedPublicCatalog({ limit: 140 });
    products = catalog.products
      .filter((product) => isPublicCatalogProduct(product))
      .filter((product) => product.status !== "sold-out");
  } catch (caught) {
    console.error("Homepage catalog load failed:", caught);
    products = [];
  }

  const { newlyAdded, goingOutFast, allProducts } = buildHomeSections(products);
  const byId = new Map(products.map((product) => [product.id, product]));
  const endingSoon = selectEndingSoon(products.map((product) => ({
    id: product.id,
    name: product.name,
    description: product.description,
    category: product.category,
    expiryDate: product.expiryDate || product.expiry_date,
    dateType: product.date_type,
    stock: product.remainingStock,
  }))).slice(0, 12);
  const endingProducts = endingSoon
    .map((entry) => byId.get(entry.item.id))
    .filter((product): product is Product => Boolean(product));

  return (
    <>
      <HomePersonalRails />
      {endingProducts.length > 0 && (
        <section className="products-section container">
          <HorizontalProductCarousel
            eyebrow="Ending soon"
            title="Labelled dates inside 48 hours"
            note="Countdown until the end of the printed date in Bangladesh time. Expired listings are not included."
            products={endingProducts}
          />
          <ul className="ending-soon-list">
            {endingSoon.map((entry) => (
              <li key={entry.item.id}>
                <strong>{entry.item.name}</strong>
                {" "}
                <EndingSoonLabel endsAt={entry.endsAt} initialLabel={entry.label} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="products-section container">
        <HorizontalProductCarousel
          eyebrow="Newly added"
          title="Fresh drops, zero waste."
          note="Just-listed bakery, fruit and fashion — new to Clear Cart."
          action="See all products"
          products={newlyAdded}
        />
      </section>
      <section className="products-section container">
        <HorizontalProductCarousel
          eyebrow="Going out fast"
          title="Before they're gone."
          note="Near-expiry food and low-stock picks — grab them before the clock runs out."
          action="See all products"
          products={goingOutFast}
        />
      </section>
      <section className="products-section container">
        <HorizontalProductCarousel
          eyebrow="Available now"
          title="Every deal in one place"
          note="The full catalog, from fresh food to fashion and home."
          action="See all products"
          products={allProducts}
        />
      </section>
    </>
  );
}

async function HomeImpactSection() {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.platformImpact);

  const impact = await getCachedPlatformImpact();

  return (
    <section className="impact-section container">
      <div>
        <Badge tone="mint">
          <Icon name="leaf" size={15} /> Platform impact
        </Badge>
        <h2>
          Food kept moving.
          <br />
          <em>Less left behind.</em>
        </h2>
        <p>
          Totals below come from confirmed and delivered orders. Environmental figures are
          estimates for grocery items only — not certified measurements.
        </p>
        <Link className="text-link" href="/account/impact">
          See your impact <Icon name="arrow" size={16} />
        </Link>
      </div>
      <HomeImpactStats
        initial={{
          ...impact.summary,
          source: impact.source,
          hasCompletedOrders: impact.hasCompletedOrders,
          error: impact.error ?? null,
        }}
      />
    </section>
  );
}

export default function Home() {
  return (
    <main id="main-content">
      <SiteHeader />
      <section className="hero">
        <div className="hero-content">
          <Badge tone="mint">
            <Icon name="leaf" size={15} /> Surplus food marketplace
          </Badge>
          <h1>
            Good food.
            <br />
            <em>Better prices.</em>
            <br />
            Less waste.
          </h1>
          <p>
            Shop discounted surplus and near-expiry groceries from verified sellers — before
            it goes unused.
          </p>
          <form className="hero-search" action="/search">
            <Icon name="search" size={20} />
            <input
              name="q"
              placeholder="Search yogurt, bread, produce…"
              aria-label="Search the Clear Cart marketplace"
            />
            <button type="submit">Search</button>
          </form>
          <div className="hero-actions">
            <Link className="button button-primary" href="/search">
              Browse deals <Icon name="arrow" size={17} />
            </Link>
            <SmartBasketTriggerButton />
            <Link className="text-link light" href="/seller">
              Sell surplus stock <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
        <aside className="hero-art" aria-label="How Clear Cart works">
          <div className="hero-panel">
            <strong>How it works</strong>
            <p>
              Sellers list food approaching expiry. You buy at a discount. Cash on delivery —
              pay when it arrives.
            </p>
          </div>
        </aside>
      </section>
      <TrustBar />
      <section className="category-section container">
        <SectionHeading
          eyebrow="Categories"
          title="Shop by type"
          action="View all"
          href="/search"
        />
        <CategoryRail />
      </section>
      <Suspense
        fallback={
          <>
            <section className="products-section container">
              <HorizontalProductCarouselSkeleton
                eyebrow="Newly added"
                title="Fresh drops, zero waste."
              />
            </section>
            <section className="products-section container">
              <HorizontalProductCarouselSkeleton
                eyebrow="Going out fast"
                title="Before they're gone."
              />
            </section>
            <section className="products-section container">
              <HorizontalProductCarouselSkeleton
                eyebrow="Available now"
                title="Every deal in one place"
              />
            </section>
          </>
        }
      >
        <HomeCatalogSections />
      </Suspense>
      <Suspense
        fallback={
          <section className="impact-section container">
            <div>
              <Badge tone="mint">
                <Icon name="leaf" size={15} /> Platform impact
              </Badge>
              <h2>
                Food kept moving.
                <br />
                <em>Less left behind.</em>
              </h2>
              <p>
                Totals come from confirmed and delivered orders. Environmental figures are estimates
                for grocery items only.
              </p>
            </div>
            <HomeImpactStatsSkeleton />
          </section>
        }
      >
        <HomeImpactSection />
      </Suspense>
      <SellerCta />
      <SiteFooter />
    </main>
  );
}

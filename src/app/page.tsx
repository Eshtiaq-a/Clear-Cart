import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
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
import { getPublicCatalog, isPublicCatalogProduct } from "@/lib/public-catalog";
import { getPlatformImpactSummary } from "@/lib/platform-impact";

const categoryRank: Record<string, number> = {
  "Groceries & Food": 0,
  "Fashion & Clothing": 1,
  Shoes: 2,
};

function productRank(product: { category: string }) {
  return categoryRank[product.category] ?? 99;
}

async function HomeCatalogSections() {
  await connection();

  let products: Awaited<ReturnType<typeof getPublicCatalog>>["products"] = [];

  try {
    const catalog = await getPublicCatalog();
    products = catalog.products
      .filter((product) => isPublicCatalogProduct(product))
      .filter((product) => product.status !== "sold-out");
  } catch (caught) {
    console.error("Homepage catalog load failed:", caught);
    products = [];
  }

  const carouselProducts = [...products].sort((a, b) => {
    const rankDifference = productRank(a) - productRank(b);
    if (rankDifference !== 0) return rankDifference;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return (
    <section className="products-section container">
      <HorizontalProductCarousel
        eyebrow="Available now"
        title="All products"
        action="See all products"
        products={carouselProducts}
      />
    </section>
  );
}

async function HomeImpactSection() {
  await connection();

  const impact = await getPlatformImpactSummary();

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
          <section className="products-section container">
            <HorizontalProductCarouselSkeleton />
          </section>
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

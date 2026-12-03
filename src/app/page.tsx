import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Badge, Icon } from "@/components/ui";
import {
  CategoryRail,
  FlashDeals,
  SectionHeading,
  SellerCta,
  SiteFooter,
  SiteHeader,
  TrustBar,
} from "@/components/marketplace";
import {
  FeaturedProducts,
  FeaturedProductsSkeleton,
} from "@/components/featured-products";
import {
  computeCatalogImpact,
  formatCo2eKg,
  formatImpactMoney,
  formatWasteKg,
} from "@/lib/impact";
import { getPublicCatalog, isPublicCatalogProduct } from "@/lib/public-catalog";

async function HomeCatalogSections() {
  // Request-time catalog: avoid baking products into a static prerender.
  await connection();

  let products = [] as Awaited<ReturnType<typeof getPublicCatalog>>["products"];
  let hardError = "";

  try {
    const catalog = await getPublicCatalog();
    products = catalog.products.filter((product) => isPublicCatalogProduct(product));
    // Soft fallback notices stay in server logs; only hard-empty failures surface as errors.
    if (products.length === 0 && catalog.error) {
      hardError = "Unable to load featured products right now.";
    }
  } catch (caught) {
    console.error("Homepage catalog load failed:", caught);
    hardError = "Unable to load featured products right now.";
    products = [];
  }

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
    <>
      <section className="products-section container">
        <SectionHeading
          eyebrow="Handpicked savings"
          title="Featured discounts"
          action="See all products"
        />
        <FeaturedProducts
          initialProducts={featuredProducts}
          initialError={hardError}
        />
      </section>
      <FlashDeals products={flashProducts} />
      <section className="impact-section container">
        <div>
          <Badge tone="mint">
            <Icon name="leaf" size={15} /> The Clear Cart impact
          </Badge>
          <h2>
            Small choices.
            <br />
            <em>Real impact.</em>
          </h2>
          <p>
            Every purchase keeps great products in use and helps sellers recover value. Your basket
            makes a difference.
          </p>
          <Link className="text-link" href="/account/impact">
            See your impact <Icon name="arrow" size={16} />
          </Link>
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
    </>
  );
}

export default function Home() {
  return (
    <main>
      <SiteHeader />
      <section className="hero">
        <div className="hero-content">
          <Badge tone="mint">
            <Icon name="leaf" size={15} /> Better for your budget. Better for the planet.
          </Badge>
          <h1>
            Good products
            <br />
            <em>deserve a last call.</em>
          </h1>
          <p>
            Discover thoughtfully priced surplus and near-expiry products before they go to waste.
            Quality finds, fair prices, a lighter footprint.
          </p>
          <form className="hero-search" action="/search">
            <Icon name="search" size={20} />
            <input
              name="q"
              placeholder="What are you looking for today?"
              aria-label="Search the Clear Cart marketplace"
            />
            <button type="submit">Search</button>
          </form>
          <div className="hero-actions">
            <Link className="button button-primary" href="/search">
              Explore fresh finds <Icon name="arrow" size={17} />
            </Link>
            <Link className="text-link light" href="/account/impact">
              See your impact <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />
          <div className="hero-sticker">
            <Icon name="leaf" size={22} /> rescued
            <br />
            not wasted
          </div>
          <div className="hero-product">
            <div className="product-glow" />
            <span>−40%</span>
            <strong>
              daily
              <br />
              essentials
            </strong>
          </div>
        </div>
      </section>
      <TrustBar />
      <section className="category-section container">
        <SectionHeading
          eyebrow="Browse with purpose"
          title="Find your next good thing"
          action="View all categories"
        />
        <CategoryRail />
      </section>
      <Suspense
        fallback={
          <section className="products-section container">
            <SectionHeading
              eyebrow="Handpicked savings"
              title="Featured discounts"
              action="See all products"
            />
            <FeaturedProductsSkeleton />
          </section>
        }
      >
        <HomeCatalogSections />
      </Suspense>
      <SiteFooter />
    </main>
  );
}

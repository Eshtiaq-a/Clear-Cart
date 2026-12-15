import { Suspense } from "react";
import { MarketplaceShell, PageIntro } from "@/components/page-shell";
import { SearchResults } from "@/components/search-results";
import { getCachedPublicCatalog } from "@/lib/cached-marketplace";

async function HydratedSearchResults() {
  const { products } = await getCachedPublicCatalog({ limit: 160 });
  return <SearchResults initialCatalog={products} />;
}

export default function SearchPage() {
  return (
    <MarketplaceShell>
      <section className="container page-section">
        <PageIntro
          eyebrow="Marketplace"
          title="Shop surplus food"
          description="Search discounted listings by name, category, price, or discount. Availability and expiry are shown on every product."
        />
        <Suspense fallback={<div className="empty-state"><strong>Loading products…</strong></div>}>
          <HydratedSearchResults />
        </Suspense>
      </section>
    </MarketplaceShell>
  );
}

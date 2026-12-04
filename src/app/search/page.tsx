import { MarketplaceShell, PageIntro } from "@/components/page-shell";
import { Suspense } from "react";
import { SearchResults } from "@/components/search-results";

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
          <SearchResults />
        </Suspense>
      </section>
    </MarketplaceShell>
  );
}

import { MarketplaceShell, PageIntro } from "@/components/page-shell";

export default function SearchLoading() {
  return (
    <MarketplaceShell>
      <section className="container page-section" aria-busy="true" aria-label="Loading deals">
        <PageIntro
          eyebrow="Marketplace"
          title="Shop surplus food"
          description="Loading fresh clearance deals…"
        />
        <div className="product-grid" style={{ marginTop: 16 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-card"
              style={{
                height: 310,
                borderRadius: 14,
                background: "var(--sand)",
                border: "1px solid var(--line)",
              }}
            />
          ))}
        </div>
      </section>
    </MarketplaceShell>
  );
}

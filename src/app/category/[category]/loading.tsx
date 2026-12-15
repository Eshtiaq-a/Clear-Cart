import { MarketplaceShell } from "@/components/page-shell";

export default function CategoryLoading() {
  return (
    <MarketplaceShell>
      <section className="container page-section" aria-busy="true" aria-label="Loading category">
        <div
          style={{
            height: 76,
            borderRadius: 14,
            background: "var(--sand)",
            marginBottom: 20,
          }}
        />
        <div className="product-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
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

import type { Metadata } from "next";
import { Suspense } from "react";
import { PersonalImpactDashboard } from "@/components/personal-impact-dashboard";
import { MarketplaceShell } from "@/components/page-shell";

export const metadata: Metadata = {
  title: "My Impact | Clear Cart",
  robots: { index: false, follow: false },
};

export const instant = false;

function ImpactFallback() {
  return (
    <section className="container page-section pid-page">
      <div className="pid-shell" aria-busy="true">
        <div className="pid-skeleton pid-skeleton-hero" />
        <div className="pid-metrics">
          <div className="pid-skeleton pid-skeleton-metric" />
          <div className="pid-skeleton pid-skeleton-metric" />
          <div className="pid-skeleton pid-skeleton-metric" />
        </div>
        <div className="pid-skeleton pid-skeleton-panel" />
      </div>
    </section>
  );
}

export default function ImpactPage() {
  return (
    <MarketplaceShell>
      <Suspense fallback={<ImpactFallback />}>
        <PersonalImpactDashboard />
      </Suspense>
    </MarketplaceShell>
  );
}

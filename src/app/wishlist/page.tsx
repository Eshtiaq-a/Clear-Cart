import { MarketplaceShell, PageIntro } from "@/components/page-shell";
import { WishlistContents } from "@/components/wishlist-contents";

export default function WishlistPage() {
  return (
    <MarketplaceShell>
      <section className="container page-section">
        <PageIntro
          eyebrow="Saved"
          title="Saved products"
          description="Products you bookmarked while browsing. Availability and prices can change."
        />
        <WishlistContents />
      </section>
    </MarketplaceShell>
  );
}

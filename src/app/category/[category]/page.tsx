import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CategoryProducts } from "@/components/category-products";
import { MarketplaceShell } from "@/components/page-shell";
import { categoryNameFromSlug, marketplaceCategories } from "@/data/categories";
import { getCachedPublicCatalog } from "@/lib/cached-marketplace";

async function HydratedCategoryProducts({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const matched = marketplaceCategories.find((item) => item.slug === category);
  if (!matched) {
    notFound();
  }
  const name = categoryNameFromSlug(category);
  const { products } = await getCachedPublicCatalog({
    category: name === "All Deals" ? null : name,
    limit: 120,
  });
  return <CategoryProducts category={category} initialProducts={products} />;
}

export default function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  return (
    <Suspense
      fallback={
        <MarketplaceShell>
          <section className="container page-section">
            <div className="empty-state"><strong>Loading category…</strong></div>
          </section>
        </MarketplaceShell>
      }
    >
      <HydratedCategoryProducts params={params} />
    </Suspense>
  );
}

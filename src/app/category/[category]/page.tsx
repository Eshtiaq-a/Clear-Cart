import { notFound } from "next/navigation";
import { CategoryProducts } from "@/components/category-products";
import { categoryNameFromSlug, marketplaceCategories } from "@/data/categories";
import { getCachedPublicCatalog } from "@/lib/cached-marketplace";

export const instant = false;

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!marketplaceCategories.some((item) => item.slug === category)) {
    notFound();
  }
  const name = categoryNameFromSlug(category);
  const { products } = await getCachedPublicCatalog({
    category: name === "All Deals" ? null : name,
    limit: 120,
  });
  return <CategoryProducts category={category} initialProducts={products} />;
}

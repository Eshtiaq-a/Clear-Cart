import { notFound } from "next/navigation";
import { CategoryProducts } from "@/components/category-products";
import { marketplaceCategories } from "@/data/categories";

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
  return <CategoryProducts category={category} />;
}

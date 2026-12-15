"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { marketplaceCategories } from "@/data/categories";
import type { Product, ProductCategory } from "@/data/products";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";
import { productRepository } from "@/lib/products";
import { scoreSearchMatch, textMatchesQuery } from "@/lib/search-text";
import { useLocale } from "./locale-provider";
import { ProductGrid } from "./page-shell";

type SortOption =
  | "recommended"
  | "expiry-soon"
  | "price-low"
  | "price-high"
  | "discount"
  | "newest";

type UrgencyPreset = "" | "48h" | "7d" | "50off" | "pickup";

function productDaysLeft(product: Product): number | null {
  const expiry = product.expiry_date ?? product.expiryDate ?? null;
  if (!expiry) return null;
  return assessExpiryTransparency({
    name: product.name,
    description: product.description,
    category: product.category,
    expiry_date: expiry,
    date_type: product.date_type ?? null,
  }).daysRemaining;
}

export function SearchResults({ initialCatalog }: { initialCatalog?: readonly Product[] } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const { tr } = useLocale();
  const initialCategory = params.get("category") ?? "All Deals";
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState(initialCategory);
  const [sortBy, setSortBy] = useState<SortOption>((params.get("sort") as SortOption) || "recommended");
  const [minPrice, setMinPrice] = useState(params.get("minPrice") ?? "");
  const [maxPrice, setMaxPrice] = useState(params.get("maxPrice") ?? "");
  const [minDiscount, setMinDiscount] = useState(params.get("discount") ?? "");
  const [availability, setAvailability] = useState<"all" | "in-stock" | "sold-out">(
    (params.get("availability") as "all" | "in-stock" | "sold-out") || "all",
  );
  const [urgency, setUrgency] = useState<UrgencyPreset>(
    (params.get("urgency") as UrgencyPreset) || "",
  );
  const [catalog, setCatalog] = useState<Product[]>(() => (initialCatalog ? [...initialCatalog] : []));
  const [isLoading, setIsLoading] = useState(!initialCatalog);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (initialCatalog) {
      setCatalog([...initialCatalog]);
      setIsLoading(false);
      return;
    }
    let active = true;

    async function loadCatalog() {
      try {
        const response = await fetch("/api/products");
        if (!response.ok) throw new Error("Unable to load products");
        const data = (await response.json()) as Product[];
        if (active) setCatalog(data);
      } catch (error) {
        console.error("All Deals catalog fetch error:", error);
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Unable to load products");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadCatalog();
    return () => {
      active = false;
    };
  }, [initialCatalog]);

  const filters = {
    query: query.trim(),
    category: category === "All Deals" ? ("All" as const) : (category as ProductCategory),
    sortBy,
    minPrice: minPrice ? Number(minPrice) : undefined,
    maxPrice: maxPrice ? Number(maxPrice) : undefined,
    minDiscount: minDiscount ? Number(minDiscount) : undefined,
    availability,
    urgency,
  };

  const matchScores = new Map<string, number>();
  let products = [...catalog];

  if (filters.query) {
    products = products.filter((product) => {
      const hay = [
        product.name,
        product.nameBn,
        product.description,
        product.category,
        product.brand,
        ...(product.keywords ?? []),
      ]
        .filter(Boolean)
        .join(" ");
      const score = scoreSearchMatch(filters.query, hay);
      if (score > 0 || textMatchesQuery(filters.query, hay)) {
        matchScores.set(product.id, Math.max(score, 0.5));
        return true;
      }
      return false;
    });
  }

  if (filters.category !== "All") {
    products = products.filter((product) => product.category === filters.category);
  }
  if (filters.minPrice !== undefined) {
    products = products.filter((product) => product.currentPrice >= filters.minPrice!);
  }
  if (filters.maxPrice !== undefined) {
    products = products.filter((product) => product.currentPrice <= filters.maxPrice!);
  }
  if (filters.minDiscount !== undefined) {
    products = products.filter(
      (product) => productRepository.calculateDiscountPercentage(product) >= filters.minDiscount!,
    );
  }
  if (availability === "in-stock") {
    products = products.filter((product) => product.status === "active" && product.remainingStock > 0);
  }
  if (availability === "sold-out") {
    products = products.filter((product) => product.status === "sold-out");
  }

  if (urgency === "48h") {
    products = products.filter((product) => {
      const days = productDaysLeft(product);
      return days !== null && days >= 0 && days <= 2;
    });
  } else if (urgency === "7d") {
    products = products.filter((product) => {
      const days = productDaysLeft(product);
      return days !== null && days >= 0 && days <= 7;
    });
  } else if (urgency === "50off") {
    products = products.filter(
      (product) => productRepository.calculateDiscountPercentage(product) >= 50,
    );
  } else if (urgency === "pickup") {
    products = products.filter((product) => product.status === "active" && product.remainingStock > 0);
  }

  if (sortBy === "recommended" && filters.query) {
    products.sort(
      (left, right) => (matchScores.get(right.id) ?? 0) - (matchScores.get(left.id) ?? 0),
    );
  } else if (sortBy === "expiry-soon") {
    products.sort((left, right) => {
      const leftDays = productDaysLeft(left) ?? 9999;
      const rightDays = productDaysLeft(right) ?? 9999;
      return leftDays - rightDays;
    });
  } else if (sortBy === "price-low") {
    products.sort((left, right) => left.currentPrice - right.currentPrice);
  } else if (sortBy === "price-high") {
    products.sort((left, right) => right.currentPrice - left.currentPrice);
  } else if (sortBy === "discount") {
    products.sort(
      (left, right) =>
        productRepository.calculateDiscountPercentage(right) -
        productRepository.calculateDiscountPercentage(left),
    );
  } else if (sortBy === "newest") {
    products.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  function updateUrl() {
    const next = new URLSearchParams();
    if (query.trim()) next.set("q", query.trim());
    if (category !== "All Deals") next.set("category", category);
    if (sortBy !== "recommended") next.set("sort", sortBy);
    if (minPrice) next.set("minPrice", minPrice);
    if (maxPrice) next.set("maxPrice", maxPrice);
    if (minDiscount) next.set("discount", minDiscount);
    if (availability !== "all") next.set("availability", availability);
    if (urgency) next.set("urgency", urgency);
    router.replace(next.size ? `/search?${next.toString()}` : "/search", { scroll: false });
  }

  function clearFilters() {
    setQuery("");
    setCategory("All Deals");
    setSortBy("recommended");
    setMinPrice("");
    setMaxPrice("");
    setMinDiscount("");
    setAvailability("all");
    setUrgency("");
    router.replace("/search", { scroll: false });
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateUrl();
  }

  function clearSearch() {
    setQuery("");
    const next = new URLSearchParams();
    if (category !== "All Deals") next.set("category", category);
    if (sortBy !== "recommended") next.set("sort", sortBy);
    if (minPrice) next.set("minPrice", minPrice);
    if (maxPrice) next.set("maxPrice", maxPrice);
    if (minDiscount) next.set("discount", minDiscount);
    if (availability !== "all") next.set("availability", availability);
    if (urgency) next.set("urgency", urgency);
    router.replace(next.size ? `/search?${next.toString()}` : "/search", { scroll: false });
  }

  const hasActiveFilters = Boolean(
    query ||
      category !== "All Deals" ||
      sortBy !== "recommended" ||
      minPrice ||
      maxPrice ||
      minDiscount ||
      availability !== "all" ||
      urgency,
  );

  return (
    <div className="listing-controls">
      {isLoading ? (
        <div className="empty-state"><strong>Loading products…</strong></div>
      ) : loadError ? (
        <div className="empty-state" role="alert"><strong>Products unavailable</strong><span>{loadError}</span></div>
      ) : (
        <>
          <form className="listing-search" onSubmit={submitSearch} role="search">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("searchPlaceholder")}
              aria-label="Search products"
            />
            {query && (
              <button type="button" onClick={clearSearch} aria-label="Clear search">
                Clear
              </button>
            )}
            <button type="submit">{tr("searchBtn")}</button>
          </form>

          <div className="urgency-chip-row" role="group" aria-label="Quick rescue filters">
            {(
              [
                ["48h", `⚡ ${tr("urgency48h")}`],
                ["7d", `⏳ ${tr("urgency7d")}`],
                ["50off", `🏷️ ${tr("urgency50Off")}`],
                ["pickup", `🏪 ${tr("urgencyPickup")}`],
              ] as const
            ).map(([key, label]) => {
              const active = urgency === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={active ? "urgency-chip active" : "urgency-chip"}
                  aria-pressed={active}
                  onClick={() => setUrgency(active ? "" : key)}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="listing-category-scroll" aria-label="Product categories">
            {marketplaceCategories.map((item) => (
              <button
                className={category === item.name ? "listing-category active" : "listing-category"}
                type="button"
                key={item.name}
                onClick={() => setCategory(item.name)}
                aria-pressed={category === item.name}
              >
                {item.name}
              </button>
            ))}
          </div>

          <div className="filter-row listing-filter-row">
            <span className="listing-count">
              <strong>{products.length}</strong> {products.length === 1 ? "result" : "results"}
            </span>
            <div className="listing-filter-options">
              <label>
                Sort
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortOption)}>
                  <option value="recommended">Recommended</option>
                  <option value="expiry-soon">{tr("sortExpirySoon")}</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="discount">Biggest discount</option>
                  <option value="newest">Newest</option>
                </select>
              </label>
              <label>
                Min ৳
                <input type="number" min="0" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="0" />
              </label>
              <label>
                Max ৳
                <input type="number" min="0" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Any" />
              </label>
              <label>
                Discount
                <select value={minDiscount} onChange={(event) => setMinDiscount(event.target.value)}>
                  <option value="">Any</option>
                  <option value="20">20%+</option>
                  <option value="30">30%+</option>
                  <option value="40">40%+</option>
                  <option value="50">50%+</option>
                </select>
              </label>
              <label>
                Stock
                <select value={availability} onChange={(event) => setAvailability(event.target.value as "all" | "in-stock" | "sold-out")}>
                  <option value="all">All</option>
                  <option value="in-stock">In stock</option>
                  <option value="sold-out">Sold out</option>
                </select>
              </label>
            </div>
            {hasActiveFilters && (
              <button className="clear-filters" type="button" onClick={clearFilters}>
                Reset filters
              </button>
            )}
          </div>
          {products.length ? (
            <ProductGrid products={products} />
          ) : (
            <div className="empty-state">
              <strong>No products match these filters</strong>
              <span>Try a broader search or clear category and price filters.</span>
              <button className="button button-primary" type="button" onClick={clearFilters}>
                View all deals
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

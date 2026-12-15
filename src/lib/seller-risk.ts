import { formatCountdownLabel } from "./expiry.ts";
import { assessExpiryTransparency } from "./expiry-transparency.ts";
import { computeSuggestedPrice, type PricingResult } from "./pricing.ts";

export type SellerRiskProduct = {
  id: string;
  name: string;
  original_price: number;
  discounted_price?: number;
  stock: number;
  category?: string | null;
  expiry_date?: string | null;
  date_type?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
};

export type SellerRiskAssessment = PricingResult & {
  productId: string;
  productName: string;
  daysToExpiry: number | null;
  countdownLabel: string | null;
  isAtRisk: boolean;
};

const URGENCY_RANK: Record<PricingResult["urgencyLevel"], number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function assessSellerProductRisk(product: SellerRiskProduct): SellerRiskAssessment {
  const pricing = computeSuggestedPrice({
    name: product.name,
    category: product.category,
    original_price: product.original_price,
    expiry_date: product.expiry_date ?? null,
    date_type: product.date_type ?? null,
    demand_level: product.demand_level ?? "medium",
    stock: product.stock,
    price_floor: product.price_floor ?? 0,
  });
  const transparency = assessExpiryTransparency({
    name: product.name,
    category: product.category,
    expiry_date: product.expiry_date ?? null,
    date_type: product.date_type ?? null,
  });
  const daysToExpiry = transparency.daysRemaining;
  const urgency = pricing.urgencyLevel;
  const isAtRisk =
    pricing.blocked
    || urgency === "critical"
    || urgency === "high"
    || (daysToExpiry !== null && daysToExpiry <= 3);

  return {
    ...pricing,
    productId: product.id,
    productName: product.name,
    daysToExpiry,
    countdownLabel: formatCountdownLabel(daysToExpiry),
    isAtRisk,
  };
}

export function assessSellerInventory(products: readonly SellerRiskProduct[]): {
  assessments: SellerRiskAssessment[];
  atRisk: SellerRiskAssessment[];
  criticalCount: number;
  highCount: number;
  atRiskCount: number;
} {
  const assessments = products
    .map(assessSellerProductRisk)
    .sort((left, right) => {
      const urgencyDelta =
        URGENCY_RANK[right.urgencyLevel] - URGENCY_RANK[left.urgencyLevel];
      if (urgencyDelta !== 0) return urgencyDelta;
      return right.riskScore - left.riskScore;
    });

  const atRisk = assessments.filter((item) => item.isAtRisk);
  const criticalCount = assessments.filter(
    (item) => item.urgencyLevel === "critical" || item.blocked,
  ).length;
  const highCount = assessments.filter((item) => item.urgencyLevel === "high").length;

  return {
    assessments,
    atRisk,
    criticalCount,
    highCount,
    atRiskCount: atRisk.length,
  };
}

export function urgencyLabel(level: PricingResult["urgencyLevel"] | "blocked"): string {
  switch (level) {
    case "blocked":
      return "Blocked";
    case "critical":
      return "Critical";
    case "high":
      return "High risk";
    case "medium":
      return "Watch";
    default:
      return "Healthy";
  }
}

import { formatCountdownLabel } from "./expiry.ts";
import {
  assessExpiryTransparency,
  dateTypeLabel,
  type ExpiryDateType,
} from "./expiry-transparency.ts";
import { computeSuggestedPrice } from "./pricing.ts";
import { formatStockAmount, normalizeStockUnit, type StockUnit } from "./stock-unit.ts";

export type RescueRiskLevel =
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "insufficient_data";

export type RescueEligibility =
  | "eligible"
  | "expired"
  | "out_of_stock"
  | "invalid_price"
  | "already_priced";

export type RescueProductInput = {
  id: string;
  name: string;
  image_url?: string | null;
  category?: string | null;
  stock: number;
  stock_unit?: string | null;
  original_price: number;
  discounted_price: number;
  expiry_date?: string | null;
  date_type?: ExpiryDateType | string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
  /** Units sold per day over the analytics window, when known. */
  salesVelocity?: number | null;
  /** Raw units sold in the analytics window, when known. */
  unitsSoldWindow?: number | null;
  salesWindowDays?: number | null;
};

export type RescueRecommendation = {
  productId: string;
  productName: string;
  imageUrl: string | null;
  stock: number;
  stockUnit: StockUnit;
  stockLabel: string;
  originalPrice: number;
  currentPrice: number;
  currentDiscountPercent: number;
  expiryDate: string | null;
  dateType: ExpiryDateType | null;
  dateTypeLabel: string;
  daysToExpiry: number | null;
  remainingShelfLifeLabel: string;
  freshnessStatus: string;
  riskLevel: RescueRiskLevel;
  eligibility: RescueEligibility;
  recommendedAction: string;
  suggestedDiscountPercent: number;
  suggestedPrice: number;
  customerSavingsPerUnit: number;
  priceFloor: number;
  explanation: string;
  dataPoints: string[];
  pricingReasons: string[];
  canApplyDiscount: boolean;
  blockedReason: string | null;
  salesVelocity: number | null;
  unitsSoldWindow: number | null;
  salesWindowDays: number | null;
  inventoryValueAtRisk: number;
};

export type RescueOverview = {
  totalProducts: number;
  productsRequiringAttention: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  insufficientDataCount: number;
  ineligibleCount: number;
  inventoryValueAtRisk: number;
};

export type RescueReport = {
  overview: RescueOverview;
  recommendations: RescueRecommendation[];
  methodology: string;
};

const RISK_RANK: Record<RescueRiskLevel, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  insufficient_data: 2,
  low: 1,
};

function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, value) * 100) / 100;
}

function percentOff(original: number, current: number): number {
  if (!(original > 0) || !Number.isFinite(current)) return 0;
  return Math.max(0, Math.round(((original - current) / original) * 100));
}

/**
 * Transparent shelf-life risk rules (not demand forecasting).
 * Expiry bands drive critical/high/medium/low; missing expiry → insufficient_data.
 */
export function classifyRescueRisk(input: {
  daysToExpiry: number | null;
  stock: number;
  demandLevel?: "low" | "medium" | "high" | null;
}): RescueRiskLevel {
  const { daysToExpiry, stock, demandLevel } = input;
  if (!(stock > 0)) return "low";
  if (daysToExpiry === null) return "insufficient_data";
  if (daysToExpiry <= 1) return "critical";
  if (daysToExpiry <= 3) return "high";
  if (daysToExpiry <= 7) return "medium";
  // Longer shelf life can still warrant monitoring when stock is heavy and demand is low.
  if (stock > 20 && demandLevel === "low") return "medium";
  return "low";
}

export function buildRescueExplanation(input: {
  riskLevel: RescueRiskLevel;
  eligibility: RescueEligibility;
  daysToExpiry: number | null;
  stock: number;
  stockLabel: string;
  currentPrice: number;
  suggestedPrice: number;
  priceFloor: number;
  canApplyDiscount: boolean;
  unitsSoldWindow: number | null;
  salesWindowDays: number | null;
}): string {
  const {
    riskLevel,
    eligibility,
    daysToExpiry,
    stockLabel,
    currentPrice,
    suggestedPrice,
    priceFloor,
    canApplyDiscount,
    unitsSoldWindow,
    salesWindowDays,
  } = input;

  if (eligibility === "expired") {
    return "Not eligible for rescue pricing: this product has already passed its best-before date and should not be offered for sale.";
  }
  if (eligibility === "out_of_stock") {
    return "No rescue recommendation: available inventory is zero, so there is nothing left to discount.";
  }
  if (eligibility === "invalid_price") {
    return "Recommendation blocked: original or selling price is invalid. Fix pricing before the engine can suggest a discount.";
  }

  const shelf =
    daysToExpiry === null
      ? "expiry/best-before is not set"
      : daysToExpiry === 0
        ? "expires today"
        : daysToExpiry === 1
          ? "only 1 day of shelf life remains"
          : `${daysToExpiry} days of shelf life remain`;

  const salesNote =
    unitsSoldWindow != null && salesWindowDays != null
      ? ` Recent sales in the last ${salesWindowDays} days: ${unitsSoldWindow} unit${unitsSoldWindow === 1 ? "" : "s"}.`
      : " Historical sales velocity was not available for this SKU, so the suggestion uses product and expiry data only.";

  if (riskLevel === "insufficient_data") {
    return `Insufficient expiry data: ${stockLabel} remain in stock, but ${shelf}. Add a best-before date so the engine can classify shelf-life risk accurately.${salesNote}`;
  }

  if (eligibility === "already_priced" || !canApplyDiscount) {
    return `${riskLevel === "critical" ? "Critical" : riskLevel === "high" ? "High" : riskLevel === "medium" ? "Medium" : "Low"} rescue priority based on shelf life (${shelf}) with ${stockLabel} still available. Current selling price ৳${currentPrice} is already at or below the rule-based suggestion ৳${suggestedPrice}${priceFloor > 0 ? ` (floor ৳${priceFloor})` : ""}, so no further automatic discount is proposed.${salesNote}`;
  }

  const priority =
    riskLevel === "critical"
      ? "Critical rescue priority"
      : riskLevel === "high"
        ? "High rescue priority"
        : riskLevel === "medium"
          ? "Medium rescue priority"
          : "Low rescue priority";

  return `${priority}: ${shelf} and ${stockLabel} remain unsold. Consider reviewing a further discount from ৳${currentPrice} toward about ৳${suggestedPrice} to improve the chance of selling before waste.${priceFloor > 0 ? ` The suggestion respects your minimum price of ৳${priceFloor}.` : ""}${salesNote} This is a rule-based estimate, not a sale guarantee.`;
}

export function assessRescueProduct(product: RescueProductInput): RescueRecommendation {
  const originalPrice = Number(product.original_price);
  const currentPrice = Number(product.discounted_price);
  const stock = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
  const stockUnit = normalizeStockUnit(product.stock_unit);
  const stockLabel = formatStockAmount(stock, stockUnit);
  const priceFloor = Number.isFinite(Number(product.price_floor))
    ? Math.max(0, Number(product.price_floor))
    : 0;
  const transparency = assessExpiryTransparency({
    category: product.category,
    expiry_date: product.expiry_date,
    date_type: product.date_type,
  });
  const daysToExpiry = transparency.daysRemaining;
  const remainingShelfLifeLabel =
    transparency.remainingShelfLifeLabel
    || formatCountdownLabel(daysToExpiry)
    || "Shelf life unknown";
  const salesVelocity =
    product.salesVelocity == null || !Number.isFinite(Number(product.salesVelocity))
      ? null
      : Math.max(0, Number(product.salesVelocity));
  const unitsSoldWindow =
    product.unitsSoldWindow == null || !Number.isFinite(Number(product.unitsSoldWindow))
      ? null
      : Math.max(0, Number(product.unitsSoldWindow));
  const salesWindowDays =
    product.salesWindowDays == null || !Number.isFinite(Number(product.salesWindowDays))
      ? null
      : Math.max(1, Number(product.salesWindowDays));

  const dataPoints: string[] = [
    `Category: ${product.category?.trim() || "not set"}`,
    `Stock: ${stockLabel}`,
    `Original price: ৳${roundCurrency(Number.isFinite(originalPrice) ? originalPrice : 0)}`,
    `Current selling price: ৳${roundCurrency(Number.isFinite(currentPrice) ? currentPrice : 0)}`,
    `Date type: ${dateTypeLabel(transparency.dateType)}`,
    `Labelled date: ${product.expiry_date?.trim() || "not set"}`,
    `Remaining shelf life: ${remainingShelfLifeLabel}`,
    `Freshness status: ${transparency.statusLabel}`,
    `Demand level: ${product.demand_level ?? "not set"}`,
    `Price floor: ${priceFloor > 0 ? `৳${roundCurrency(priceFloor)}` : "not set"}`,
  ];
  if (unitsSoldWindow != null && salesWindowDays != null) {
    dataPoints.push(
      `Units sold (last ${salesWindowDays}d): ${unitsSoldWindow}`,
      `Sales velocity: ${roundCurrency(salesVelocity ?? 0)} units/day`,
    );
  } else {
    dataPoints.push("Sales velocity: unavailable");
  }

  const shared = {
    productId: product.id,
    productName: product.name,
    imageUrl: product.image_url ?? null,
    stock,
    stockUnit,
    stockLabel,
    expiryDate: product.expiry_date ?? null,
    dateType: transparency.dateType,
    dateTypeLabel: transparency.dateTypeLabel,
    daysToExpiry,
    remainingShelfLifeLabel,
    freshnessStatus: transparency.status,
    salesVelocity,
    unitsSoldWindow,
    salesWindowDays,
  };

  if (!Number.isFinite(originalPrice) || originalPrice <= 0 || !Number.isFinite(currentPrice) || currentPrice < 0) {
    return {
      ...shared,
      originalPrice: Number.isFinite(originalPrice) ? originalPrice : 0,
      currentPrice: Number.isFinite(currentPrice) ? currentPrice : 0,
      currentDiscountPercent: 0,
      riskLevel: "insufficient_data",
      eligibility: "invalid_price",
      recommendedAction: "Fix invalid pricing before rescue suggestions can run",
      suggestedDiscountPercent: 0,
      suggestedPrice: 0,
      customerSavingsPerUnit: 0,
      priceFloor,
      explanation: buildRescueExplanation({
        riskLevel: "insufficient_data",
        eligibility: "invalid_price",
        daysToExpiry,
        stock,
        stockLabel,
        currentPrice: Number.isFinite(currentPrice) ? currentPrice : 0,
        suggestedPrice: 0,
        priceFloor,
        canApplyDiscount: false,
        unitsSoldWindow,
        salesWindowDays,
      }),
      dataPoints,
      pricingReasons: ["Invalid original or selling price"],
      canApplyDiscount: false,
      blockedReason: "Invalid price",
      inventoryValueAtRisk: 0,
    };
  }

  if (stock <= 0) {
    return {
      ...shared,
      originalPrice,
      currentPrice,
      currentDiscountPercent: percentOff(originalPrice, currentPrice),
      riskLevel: "low",
      eligibility: "out_of_stock",
      recommendedAction: "No rescue action — restock or archive if listing is finished",
      suggestedDiscountPercent: 0,
      suggestedPrice: roundCurrency(currentPrice),
      customerSavingsPerUnit: 0,
      priceFloor,
      explanation: buildRescueExplanation({
        riskLevel: "low",
        eligibility: "out_of_stock",
        daysToExpiry,
        stock,
        stockLabel,
        currentPrice,
        suggestedPrice: currentPrice,
        priceFloor,
        canApplyDiscount: false,
        unitsSoldWindow,
        salesWindowDays,
      }),
      dataPoints,
      pricingReasons: ["Out of stock"],
      canApplyDiscount: false,
      blockedReason: "Out of stock",
      inventoryValueAtRisk: 0,
    };
  }

  // Align with Expiry Transparency: unsafe/expired products cannot get sell-on discounts.
  if (transparency.status === "expired") {
    return {
      ...shared,
      originalPrice,
      currentPrice,
      currentDiscountPercent: percentOff(originalPrice, currentPrice),
      riskLevel: "critical",
      eligibility: "expired",
      recommendedAction: "Do not discount for resale — remove or dispose per your policy",
      suggestedDiscountPercent: 0,
      suggestedPrice: roundCurrency(currentPrice),
      customerSavingsPerUnit: 0,
      priceFloor,
      explanation: `${transparency.safetyNote} Smart Rescue will not recommend a discount-to-sell action.`,
      dataPoints,
      pricingReasons: ["Expired or delivery-ineligible products cannot receive a rescue discount"],
      canApplyDiscount: false,
      blockedReason: "Product is not eligible for sale",
      inventoryValueAtRisk: roundCurrency(currentPrice * stock),
    };
  }

  const pricing = computeSuggestedPrice({
    original_price: originalPrice,
    expiry_date: product.expiry_date ?? null,
    date_type: product.date_type ?? null,
    demand_level: product.demand_level ?? "medium",
    stock,
    price_floor: priceFloor,
    salesVelocity,
    category: product.category,
  });

  const riskLevel = transparency.missingExpiry
    ? "insufficient_data"
    : classifyRescueRisk({
      daysToExpiry,
      stock,
      demandLevel: product.demand_level ?? null,
    });

  let suggestedPrice = roundCurrency(pricing.suggestedPrice);
  if (priceFloor > 0 && suggestedPrice < priceFloor) {
    suggestedPrice = roundCurrency(priceFloor);
  }
  if (suggestedPrice > originalPrice) {
    suggestedPrice = roundCurrency(originalPrice);
  }

  const suggestedDiscountPercent = percentOff(originalPrice, suggestedPrice);
  const needsFurtherDiscount = suggestedPrice < currentPrice - 0.009;
  const canApplyDiscount =
    !transparency.missingExpiry
    && needsFurtherDiscount
    && suggestedPrice >= 0
    && suggestedPrice <= originalPrice
    && (priceFloor <= 0 || suggestedPrice >= priceFloor - 0.009);

  const eligibility: RescueEligibility = canApplyDiscount ? "eligible" : "already_priced";
  const customerSavingsPerUnit = canApplyDiscount
    ? roundCurrency(Math.max(0, currentPrice - suggestedPrice))
    : 0;

  const recommendedAction = (() => {
    if (riskLevel === "insufficient_data") {
      return "Add expiry/best-before date and date type, then re-run Smart Rescue";
    }
    if (transparency.status === "past_best_before") {
      return canApplyDiscount
        ? `Past best-before (quality). Review further discount to about ৳${suggestedPrice}`
        : "Past best-before (quality) — monitor listing; no further discount proposed";
    }
    if (canApplyDiscount) {
      return `Review further discount to about ৳${suggestedPrice} (${suggestedDiscountPercent}% off original)`;
    }
    if (riskLevel === "critical" || riskLevel === "high") {
      return "Monitor closely — current price already matches or beats the rule-based suggestion";
    }
    return "No immediate discount change required";
  })();

  const inventoryValueAtRisk =
    riskLevel === "critical" || riskLevel === "high" || riskLevel === "medium"
      ? roundCurrency(currentPrice * stock)
      : 0;

  return {
    ...shared,
    originalPrice: roundCurrency(originalPrice),
    currentPrice: roundCurrency(currentPrice),
    currentDiscountPercent: percentOff(originalPrice, currentPrice),
    riskLevel,
    eligibility,
    recommendedAction,
    suggestedDiscountPercent,
    suggestedPrice,
    customerSavingsPerUnit,
    priceFloor: roundCurrency(priceFloor),
    explanation: `${buildRescueExplanation({
      riskLevel,
      eligibility,
      daysToExpiry,
      stock,
      stockLabel,
      currentPrice: roundCurrency(currentPrice),
      suggestedPrice,
      priceFloor: roundCurrency(priceFloor),
      canApplyDiscount,
      unitsSoldWindow,
      salesWindowDays,
    })} Date type: ${transparency.dateTypeLabel}. ${transparency.safetyNote}`,
    dataPoints,
    pricingReasons: pricing.reasons,
    canApplyDiscount,
    blockedReason: null,
    inventoryValueAtRisk,
  };
}

export function buildSmartRescueReport(
  products: readonly RescueProductInput[],
): RescueReport {
  const recommendations = products
    .map(assessRescueProduct)
    .sort((left, right) => {
      const rankDelta = RISK_RANK[right.riskLevel] - RISK_RANK[left.riskLevel];
      if (rankDelta !== 0) return rankDelta;
      const leftDays = left.daysToExpiry ?? Number.POSITIVE_INFINITY;
      const rightDays = right.daysToExpiry ?? Number.POSITIVE_INFINITY;
      if (leftDays !== rightDays) return leftDays - rightDays;
      return right.inventoryValueAtRisk - left.inventoryValueAtRisk;
    });

  const attention = recommendations.filter((item) =>
    item.eligibility === "eligible"
    || item.riskLevel === "critical"
    || item.riskLevel === "high"
    || item.riskLevel === "medium"
    || item.riskLevel === "insufficient_data"
    || item.eligibility === "expired"
  );

  const overview: RescueOverview = {
    totalProducts: recommendations.length,
    productsRequiringAttention: attention.length,
    criticalCount: recommendations.filter((item) => item.riskLevel === "critical").length,
    highCount: recommendations.filter((item) => item.riskLevel === "high").length,
    mediumCount: recommendations.filter((item) => item.riskLevel === "medium").length,
    lowCount: recommendations.filter((item) => item.riskLevel === "low").length,
    insufficientDataCount: recommendations.filter((item) => item.riskLevel === "insufficient_data").length,
    ineligibleCount: recommendations.filter((item) =>
      item.eligibility === "expired"
      || item.eligibility === "out_of_stock"
      || item.eligibility === "invalid_price"
    ).length,
    inventoryValueAtRisk: roundCurrency(
      recommendations
        .filter((item) =>
          item.riskLevel === "critical"
          || item.riskLevel === "high"
          || item.riskLevel === "medium"
        )
        .reduce((sum, item) => sum + item.inventoryValueAtRisk, 0),
    ),
  };

  return {
    overview,
    recommendations,
    methodology:
      "Rule-based Smart Rescue Engine using expiry shelf life, stock, demand level, current vs suggested price, optional sales velocity, and seller price floor. Not a trained ML model and not a sale guarantee.",
  };
}

export function rescueRiskLabel(level: RescueRiskLevel): string {
  switch (level) {
    case "critical":
      return "Critical";
    case "high":
      return "High risk";
    case "medium":
      return "Medium";
    case "insufficient_data":
      return "Insufficient data";
    default:
      return "Low";
  }
}

/** Validate a seller-approved discount against existing pricing constraints. */
export function validateRescueDiscountApply(input: {
  originalPrice: number;
  currentPrice: number;
  suggestedPrice: number;
  priceFloor?: number | null;
}): { ok: true; nextPrice: number } | { ok: false; error: string } {
  const originalPrice = Number(input.originalPrice);
  const suggestedPrice = roundCurrency(Number(input.suggestedPrice));
  const priceFloor = Number.isFinite(Number(input.priceFloor))
    ? Math.max(0, Number(input.priceFloor))
    : 0;

  if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
    return { ok: false, error: "Invalid original price" };
  }
  if (!Number.isFinite(suggestedPrice) || suggestedPrice < 0) {
    return { ok: false, error: "Invalid recommended price" };
  }
  if (suggestedPrice > originalPrice) {
    return { ok: false, error: "Recommended price cannot exceed original price" };
  }
  if (priceFloor > 0 && suggestedPrice < priceFloor) {
    return { ok: false, error: "Recommended price is below your minimum price floor" };
  }
  if (!(suggestedPrice < Number(input.currentPrice) - 0.009)) {
    return { ok: false, error: "Recommended price is not a further discount from the current selling price" };
  }
  return { ok: true, nextPrice: suggestedPrice };
}

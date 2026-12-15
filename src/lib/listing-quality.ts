import {
  assessExpiryTransparency,
  type ExpiryDateType,
} from "./expiry-transparency.ts";
import { marketplaceCategories } from "../data/categories.ts";
import { isImplausibleOriginalPrice, originalPriceCap } from "./price-caps.ts";
import { isAllowedProductImageUrl } from "./product-image.ts";
import { isValidStockQuantity, normalizeStockUnit, type StockUnit } from "./stock-unit.ts";

export type ListingQualitySeverity = "required" | "recommended";

export type ListingQualityItem = {
  id: string;
  label: string;
  ok: boolean;
  severity: ListingQualitySeverity;
  detail: string;
};

export type ListingQualityInput = {
  name: string;
  description: string;
  category: string;
  original_price: number | string;
  discounted_price: number | string;
  stock: number | string;
  stock_unit?: string | null;
  image_url?: string | null;
  hasLocalImageFile?: boolean;
  expiry_date?: string | null;
  date_type?: ExpiryDateType | string | null;
  storage_instructions?: string | null;
  product_condition?: string | null;
  manufacturing_date?: string | null;
  batch_code?: string | null;
  price_floor?: number | string | null;
};

export type ListingQualityReport = {
  items: ListingQualityItem[];
  requiredPassed: number;
  requiredTotal: number;
  recommendedPassed: number;
  recommendedTotal: number;
  readyToPublish: boolean;
  summary: string;
};

const taxonomy = new Set<string>(
  marketplaceCategories.filter((item) => item.slug !== "all").map((item) => item.name),
);

/** Shared denylist for listing copy. Keep in sync with listing-assist claims filter. */
export function unsupportedClaimPattern(): RegExp {
  return /\b(organic certified|usda organic|halal certified|bsti approved|fda[- ]approved|iso[- ]?certified|iso\s*\d+|clinically proven|100%\s*safe|100%\s*natural|doctor recommended|cures?|guaranteed weight loss|government approved|who approved|lab tested|inspected for sale)\b/i;
}

function asNumber(value: number | string | null | undefined): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

/** Deterministic listing completion / quality checklist — no fake scores. */
export function assessListingQuality(input: ListingQualityInput): ListingQualityReport {
  const name = input.name.trim();
  const description = input.description.trim();
  const category = input.category.trim();
  const original = asNumber(input.original_price);
  const discounted = asNumber(input.discounted_price);
  const stock = asNumber(input.stock);
  const stockUnit = normalizeStockUnit(input.stock_unit) as StockUnit;
  const priceFloor = input.price_floor === "" || input.price_floor == null
    ? 0
    : asNumber(input.price_floor);
  const transparency = assessExpiryTransparency({
    name,
    description,
    category,
    expiry_date: input.expiry_date,
    date_type: input.date_type,
    storage_instructions: input.storage_instructions,
    product_condition: input.product_condition,
    manufacturing_date: input.manufacturing_date,
    batch_code: input.batch_code,
  });
  const claimPattern = unsupportedClaimPattern();

  const items: ListingQualityItem[] = [
    {
      id: "name",
      label: "Product title",
      severity: "required",
      ok: name.length >= 3,
      detail: name.length >= 3 ? "Title looks usable." : "Enter a clear product title (at least 3 characters).",
    },
    {
      id: "description",
      label: "Description",
      severity: "required",
      ok: description.length >= 24,
      detail: description.length >= 24
        ? "Description has enough detail to review."
        : "Add a fuller description buyers can understand (about 24+ characters).",
    },
    {
      id: "category",
      label: "Category",
      severity: "required",
      ok: taxonomy.has(category),
      detail: taxonomy.has(category)
        ? "Category matches Clear Cart taxonomy."
        : "Pick an existing Clear Cart category from the list.",
    },
    {
      id: "original_price",
      label: "Original price",
      severity: "required",
      ok: original > 0,
      detail: original > 0 ? `Original price ৳${Math.round(original)}.` : "Enter a valid original price greater than 0.",
    },
    {
      id: "plausible_price",
      label: "Plausible original price",
      severity: "required",
      ok: !(original > 0) || !isImplausibleOriginalPrice(category, original),
      detail: isImplausibleOriginalPrice(category, original)
        ? `Original price ৳${Math.round(original)} looks implausible for this category (typical single items are at or below ৳${originalPriceCap(category)}). Correct it before publishing.`
        : "Original price is within a typical range for this category.",
    },
    {
      id: "discounted_price",
      label: "Selling price",
      severity: "required",
      ok: discounted > 0 && original > 0 && discounted <= original,
      detail: discounted > 0 && original > 0 && discounted <= original
        ? `Selling price ৳${Math.round(discounted)}.`
        : "Selling price must be greater than 0 and no higher than the original price.",
    },
    {
      id: "stock",
      label: "Quantity",
      severity: "required",
      ok: isValidStockQuantity(stock, stockUnit) && stock > 0,
      detail: isValidStockQuantity(stock, stockUnit) && stock > 0
        ? "Stock quantity looks valid."
        : "Enter available stock greater than 0.",
    },
    {
      id: "expiry",
      label: "Expiry / best-before",
      severity: transparency.categoryPolicy.expiryRequiredOnCreate ? "required" : "recommended",
      ok: transparency.categoryPolicy.expiryRequiredOnCreate
        ? Boolean(input.expiry_date) && Boolean(input.date_type) && transparency.isPurchasable
        : transparency.isPurchasable,
      detail: (() => {
        if (transparency.categoryPolicy.expiryRequiredOnCreate && !input.expiry_date) {
          return "This category requires an expiry or best-before date.";
        }
        if (input.expiry_date && transparency.categoryPolicy.expiryRequiredOnCreate && !input.date_type) {
          return "Choose Use by or Best before for the labelled date.";
        }
        if (!transparency.isPurchasable) {
          return "Labelled date makes this listing ineligible for sale.";
        }
        if (!input.expiry_date) {
          return "Optional for this category, but still helpful for Smart Rescue.";
        }
        return `${transparency.dateTypeLabel}: ${input.expiry_date} (${transparency.statusLabel}).`;
      })(),
    },
    {
      id: "image",
      label: "Product image",
      severity: "recommended",
      ok: Boolean(input.hasLocalImageFile || isAllowedProductImageUrl(input.image_url)),
      detail: input.hasLocalImageFile || isAllowedProductImageUrl(input.image_url)
        ? "Image provided."
        : "Add a photo hosted on Clear Cart storage, Unsplash, or placehold.co (recommended).",
    },
    {
      id: "description_clarity",
      label: "Description clarity",
      severity: "recommended",
      ok: description.length >= 60 && !/\b(fda-approved|clinically proven|miracle)\b/i.test(description),
      detail: description.length >= 60
        ? "Description length looks clear enough for shoppers."
        : "Consider expanding the description with condition, contents, and honest limitations.",
    },
    {
      id: "unsupported_claims",
      label: "Unsupported product claims",
      severity: "required",
      ok: !claimPattern.test(`${name} ${description}`),
      detail: !claimPattern.test(`${name} ${description}`)
        ? "No high-risk unsupported certification or health claims detected."
        : "Remove unsupported certification or health claims before publishing.",
    },
    {
      id: "price_consistency",
      label: "Price consistency",
      severity: "recommended",
      ok: !(original > 0 && discounted >= 0 && discounted > original * 0.98 && transparency.status === "near_expiry"),
      detail: original > 0 && discounted >= 0 && discounted > original * 0.98 && transparency.status === "near_expiry"
        ? "Near-dated stock usually needs a clearer discount versus original price."
        : "Price relationship looks consistent with the current listing data.",
    },
    {
      id: "storage",
      label: "Storage instructions",
      severity: "recommended",
      ok: !transparency.categoryPolicy.expiryRequiredOnCreate || Boolean(input.storage_instructions?.trim()),
      detail: !transparency.categoryPolicy.expiryRequiredOnCreate || input.storage_instructions?.trim()
        ? "Storage guidance is present or not required."
        : "Add storage instructions for perishable listings.",
    },
    {
      id: "price_floor",
      label: "Price floor",
      severity: "recommended",
      ok: !Number.isFinite(priceFloor) || priceFloor < 0
        ? false
        : priceFloor <= (original || 0),
      detail: !Number.isFinite(priceFloor) || priceFloor < 0
        ? "Price floor must be 0 or higher."
        : priceFloor > (original || 0)
          ? "Price floor cannot exceed original price."
          : priceFloor > 0
            ? `Floor set at ৳${Math.round(priceFloor)}.`
            : "No floor set — optional but useful for AI discount suggestions.",
    },
  ];

  const required = items.filter((item) => item.severity === "required");
  const recommended = items.filter((item) => item.severity === "recommended");
  const requiredPassed = required.filter((item) => item.ok).length;
  const recommendedPassed = recommended.filter((item) => item.ok).length;
  const readyToPublish = required.every((item) => item.ok);

  return {
    items,
    requiredPassed,
    requiredTotal: required.length,
    recommendedPassed,
    recommendedTotal: recommended.length,
    readyToPublish,
    summary: readyToPublish
      ? `Ready to publish: ${requiredPassed}/${required.length} required checks passed.`
      : `Complete required fields first: ${requiredPassed}/${required.length} required checks passed.`,
  };
}

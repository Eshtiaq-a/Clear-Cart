import { daysUntilExpiry, DELIVERY_LEAD_DAYS, formatCountdownLabel, marketToday, parseExpiryDate } from "./expiry.ts";
import { decideExpiryRequirement, PERISHABLE_CATEGORIES } from "./food-signals.ts";

export type ExpiryDateType = "best_before" | "use_by";

export type ProductCondition =
  | "new"
  | "like_new"
  | "good"
  | "fair"
  | "packaging_damaged";

export type FreshnessStatus =
  | "fresh"
  | "approaching"
  | "near_expiry"
  | "past_best_before"
  | "expired"
  | "missing_expiry";

export type ExpiryTransparencyInput = {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  expiry_date?: string | null;
  date_type?: string | null;
  storage_instructions?: string | null;
  product_condition?: string | null;
  manufacturing_date?: string | null;
  batch_code?: string | null;
  /** Seller explicitly confirmed a non-food category despite food-like text. */
  category_change_confirmed?: boolean;
};

export type CategoryExpiryPolicy = {
  /** Categories that should collect a dated label when listing. */
  expiryRequiredOnCreate: boolean;
  /** Days remaining at/below this value → near_expiry. */
  nearDays: number;
  /** Days remaining at/below this value (and above near) → approaching. */
  approachingDays: number;
  preferredDateType: ExpiryDateType;
  label: string;
};

export type ExpiryTransparencyAssessment = {
  dateType: ExpiryDateType | null;
  dateTypeLabel: string;
  expiryDate: string | null;
  manufacturingDate: string | null;
  daysRemaining: number | null;
  remainingShelfLifeLabel: string;
  status: FreshnessStatus;
  statusLabel: string;
  freshnessTone: "ok" | "soon" | "urgent" | "critical" | "missing";
  storageInstructions: string | null;
  productCondition: string | null;
  productConditionLabel: string | null;
  batchCode: string | null;
  safetyNote: string;
  /** Safe to offer for sale / cart / checkout under Clear Cart policy. */
  isPurchasable: boolean;
  /** Eligible for Smart Rescue discount-to-sell recommendations. */
  isRescueEligible: boolean;
  missingExpiry: boolean;
  categoryPolicy: CategoryExpiryPolicy;
};

const CONDITION_LABELS: Record<ProductCondition, string> = {
  new: "New",
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  packaging_damaged: "Packaging damaged",
};

const FOOD_LIKE = PERISHABLE_CATEGORIES.has("Groceries & Food")
  ? new Set(["Groceries & Food"])
  : new Set<string>();

const PERSONAL_CARE_LIKE = new Set([
  "Beauty & Personal Care",
  "Baby & Kids",
]);

export function normalizeExpiryDateType(value: unknown): ExpiryDateType | null {
  if (value === "best_before" || value === "use_by") return value;
  return null;
}

export function normalizeProductCondition(value: unknown): ProductCondition | null {
  if (
    value === "new"
    || value === "like_new"
    || value === "good"
    || value === "fair"
    || value === "packaging_damaged"
  ) {
    return value;
  }
  return null;
}

export function getCategoryExpiryPolicy(category?: string | null): CategoryExpiryPolicy {
  const name = (category || "").trim();
  if (FOOD_LIKE.has(name)) {
    return {
      expiryRequiredOnCreate: true,
      nearDays: 3,
      approachingDays: 7,
      preferredDateType: "use_by",
      label: "Perishable food",
    };
  }
  if (PERSONAL_CARE_LIKE.has(name)) {
    return {
      expiryRequiredOnCreate: true,
      nearDays: 7,
      approachingDays: 30,
      preferredDateType: "best_before",
      label: "Personal care / baby",
    };
  }
  if (name === "Kitchen & Appliances") {
    return {
      expiryRequiredOnCreate: false,
      nearDays: 14,
      approachingDays: 45,
      preferredDateType: "best_before",
      label: "Kitchen",
    };
  }
  return {
    expiryRequiredOnCreate: false,
    nearDays: 14,
    approachingDays: 60,
    preferredDateType: "best_before",
    label: "General merchandise",
  };
}

export function dateTypeLabel(dateType: ExpiryDateType | null): string {
  if (dateType === "use_by") return "Use by";
  if (dateType === "best_before") return "Best before";
  return "Expiry date (type not specified)";
}

export function freshnessStatusLabel(status: FreshnessStatus): string {
  switch (status) {
    case "fresh":
      return "Fresh / sufficient shelf life";
    case "approaching":
      return "Approaching labelled date";
    case "near_expiry":
      return "Near labelled date";
    case "past_best_before":
      return "Past best-before (quality)";
    case "expired":
      return "Expired / not for sale";
    default:
      return "Missing expiry information";
  }
}

export function formatExpiryDisplayDate(expiry?: string | null): string | null {
  const parsed = parseExpiryDate(expiry);
  if (!parsed) return null;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function remainingLabel(days: number | null, missing: boolean): string {
  if (missing || days === null) return "Shelf life unknown — expiry not provided";
  const countdown = formatCountdownLabel(days);
  if (countdown) return countdown;
  if (days > 7) return `Approximately ${days} days remaining`;
  return `${days} days remaining`;
}

/**
 * Central freshness / eligibility assessment. Checkout, pricing, Smart Rescue,
 * listing quality, and the SQL function `listing_is_sellable` must follow this.
 *
 * Dates are Asia/Dhaka calendar dates (see marketToday).
 *
 * Deliberate best-before vs use-by policy (commercial sale, not donation):
 * - use_by, or an unspecified/legacy date on a dated listing: not sellable unless
 *   at least DELIVERY_LEAD_DAYS (2) remain, so the item is still inside its
 *   use-by date on estimated cash-on-delivery arrival.
 * - best_before: quality date. Sellable on the labelled day (0 days) and while
 *   the date is still ahead. The 2-day lead does NOT block it. Once the labelled
 *   date is in the past, it is NOT sellable. Bangladesh Food Safety Act 2013
 *   s.29 criminalises selling food after its expiry, and local date labels are
 *   often ambiguous, so Clear Cart does not sell after a labelled date. OLIO can
 *   share past-best-before donations after volunteer checks; this marketplace
 *   does not perform those checks.
 * - Missing date on an expiry-required category (or food-signalled name): not
 *   publishable and not purchasable.
 * - Known non-perishable categories (electronics, fashion, books, furniture, and
 *   the rest of the non-dated taxonomy): dates are ignored for sellability and
 *   for expiry discounts, unless the name/description has a food signal and the
 *   seller has not confirmed the category change.
 * - No category at all, but a date is present: treated as dated food (strict),
 *   so legacy callers cannot skip the check by omitting category.
 */
export function assessExpiryTransparency(
  input: ExpiryTransparencyInput,
  now = new Date(),
): ExpiryTransparencyAssessment {
  const categoryPolicy = getCategoryExpiryPolicy(input.category);
  const dateType = normalizeExpiryDateType(input.date_type);
  const expiryDate = typeof input.expiry_date === "string" && input.expiry_date.trim()
    ? input.expiry_date.trim()
    : null;
  const manufacturingDate =
    typeof input.manufacturing_date === "string" && input.manufacturing_date.trim()
      ? input.manufacturing_date.trim()
      : null;
  const storageInstructions =
    typeof input.storage_instructions === "string" && input.storage_instructions.trim()
      ? input.storage_instructions.trim()
      : null;
  const condition = normalizeProductCondition(input.product_condition);
  const batchCode =
    typeof input.batch_code === "string" && input.batch_code.trim()
      ? input.batch_code.trim()
      : null;

  const requirement = decideExpiryRequirement({
    name: input.name,
    description: input.description,
    category: input.category,
    categoryChangeConfirmed: input.category_change_confirmed,
  });
  const datedWithoutCategory = !String(input.category || "").trim() && Boolean(expiryDate);
  const applyExpiryRules = requirement.expiryRequired || datedWithoutCategory;
  if (applyExpiryRules && !categoryPolicy.expiryRequiredOnCreate) {
    // Food-signalled text, or a dated listing with no category, uses the food policy.
    Object.assign(categoryPolicy, getCategoryExpiryPolicy("Groceries & Food"));
  }

  const missingExpiry = !expiryDate;
  const daysRemaining = applyExpiryRules
    ? daysUntilExpiry(expiryDate, marketToday(now))
    : null;

  let status: FreshnessStatus = "missing_expiry";
  let isPurchasable = true;
  let isRescueEligible = false;

  if (!applyExpiryRules) {
    status = missingExpiry ? "missing_expiry" : "fresh";
    isPurchasable = true;
    isRescueEligible = false;
  } else if (missingExpiry || daysRemaining === null) {
    status = "missing_expiry";
    isPurchasable = false;
    isRescueEligible = false;
  } else if (daysRemaining < 0) {
    if (dateType === "best_before") {
      status = "past_best_before";
      isPurchasable = false;
      isRescueEligible = false;
    } else {
      // use_by or legacy unspecified date_type
      status = "expired";
      isPurchasable = false;
      isRescueEligible = false;
    }
  } else if (dateType !== "best_before" && daysRemaining < DELIVERY_LEAD_DAYS) {
    // COD lead-time: use_by / legacy products that would expire before delivery stay unsellable.
    status = "expired";
    isPurchasable = false;
    isRescueEligible = false;
  } else if (daysRemaining <= categoryPolicy.nearDays) {
    status = "near_expiry";
    isPurchasable = true;
    isRescueEligible = true;
  } else if (daysRemaining <= categoryPolicy.approachingDays) {
    status = "approaching";
    isPurchasable = true;
    isRescueEligible = true;
  } else {
    status = "fresh";
    isPurchasable = true;
    isRescueEligible = false;
  }

  const safetyNote = (() => {
    if (status === "expired") {
      return dateType === "use_by"
        ? "This product is past its use-by date (or would expire before delivery) and is not available for purchase."
        : "This product’s labelled date has passed under legacy/unspecified dating rules, so it is not available for purchase.";
    }
    if (status === "past_best_before") {
      return "This best-before date has passed. Clear Cart does not sell food after its labelled date, so it is not available for purchase.";
    }
    if (status === "missing_expiry") {
      return applyExpiryRules
        ? "Expiry or best-before information is missing. This listing cannot be published or purchased until a dated label is added."
        : "No dated label is required for this category.";
    }
    if (status === "near_expiry") {
      return "Limited remaining shelf life — check storage guidance and plan to use soon after delivery.";
    }
    if (status === "approaching") {
      return "The labelled date is approaching. Review storage instructions before purchase.";
    }
    return "Sufficient remaining shelf life based on the labelled date and category policy.";
  })();

  let freshnessTone: ExpiryTransparencyAssessment["freshnessTone"] = "ok";
  if (status === "missing_expiry") freshnessTone = "missing";
  else if (status === "expired") freshnessTone = "critical";
  else if (status === "past_best_before" || status === "near_expiry") freshnessTone = "urgent";
  else if (status === "approaching") freshnessTone = "soon";

  return {
    dateType,
    dateTypeLabel: dateTypeLabel(dateType),
    expiryDate,
    manufacturingDate,
    daysRemaining,
    remainingShelfLifeLabel: remainingLabel(daysRemaining, missingExpiry),
    status,
    statusLabel: freshnessStatusLabel(status),
    freshnessTone,
    storageInstructions,
    productCondition: condition,
    productConditionLabel: condition ? CONDITION_LABELS[condition] : null,
    batchCode,
    safetyNote,
    isPurchasable,
    isRescueEligible: Boolean(isRescueEligible && status !== "expired" && status !== "missing_expiry"),
    missingExpiry,
    categoryPolicy,
  };
}

export type ExpiryFieldValidation =
  | { ok: true; values: {
    expiry_date: string | null;
    date_type: ExpiryDateType | null;
    storage_instructions: string | null;
    product_condition: ProductCondition | null;
    manufacturing_date: string | null;
    batch_code: string | null;
  } }
  | { ok: false; error: string };

function parseOptionalDate(value: unknown, fieldLabel: string): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: `${fieldLabel} must be a date string` };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!parseExpiryDate(trimmed)) return { ok: false, error: `${fieldLabel} is not a valid date` };
  return { ok: true, value: trimmed };
}

/** Server-side validation for seller create/update expiry transparency fields. */
export function validateExpiryTransparencyFields(input: {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  expiry_date?: unknown;
  date_type?: unknown;
  storage_instructions?: unknown;
  product_condition?: unknown;
  manufacturing_date?: unknown;
  batch_code?: unknown;
  category_change_confirmed?: boolean;
  /**
   * Ignored when the category or a food signal already requires a date.
   * Callers cannot waive expiry for food by passing false.
   */
  requireExpiry?: boolean;
}): ExpiryFieldValidation {
  const category = typeof input.category === "string" ? input.category : "";
  const policy = getCategoryExpiryPolicy(category);
  const requirement = decideExpiryRequirement({
    name: input.name,
    description: input.description,
    category,
    categoryChangeConfirmed: input.category_change_confirmed,
  });
  const requireExpiry = requirement.expiryRequired || Boolean(input.requireExpiry);

  const expiryParsed = parseOptionalDate(input.expiry_date, "Expiry / best-before date");
  if (!expiryParsed.ok) return expiryParsed;
  const manufacturingParsed = parseOptionalDate(input.manufacturing_date, "Manufacturing date");
  if (!manufacturingParsed.ok) return manufacturingParsed;

  let dateType = normalizeExpiryDateType(input.date_type);
  if (input.date_type !== undefined && input.date_type !== null && input.date_type !== "" && !dateType) {
    return { ok: false, error: "Date type must be best_before or use_by" };
  }

  const condition = input.product_condition === undefined || input.product_condition === null || input.product_condition === ""
    ? null
    : normalizeProductCondition(input.product_condition);
  if (
    input.product_condition !== undefined
    && input.product_condition !== null
    && input.product_condition !== ""
    && !condition
  ) {
    return { ok: false, error: "Product condition is invalid" };
  }

  const storage =
    typeof input.storage_instructions === "string" && input.storage_instructions.trim()
      ? input.storage_instructions.trim().slice(0, 500)
      : null;
  const batch =
    typeof input.batch_code === "string" && input.batch_code.trim()
      ? input.batch_code.trim().slice(0, 80)
      : null;

  if (requireExpiry && !expiryParsed.value) {
    return {
      ok: false,
      error: `${policy.label} listings require an expiry or best-before date`,
    };
  }

  if (expiryParsed.value && !dateType && requireExpiry) {
    dateType = policy.preferredDateType;
  }

  if (
    manufacturingParsed.value
    && expiryParsed.value
    && manufacturingParsed.value > expiryParsed.value
  ) {
    return { ok: false, error: "Manufacturing date cannot be after the expiry / best-before date" };
  }

  if (expiryParsed.value || requireExpiry) {
    const assessment = assessExpiryTransparency({
      category,
      expiry_date: expiryParsed.value,
      date_type: dateType,
      name: input.name,
      description: input.description,
      category_change_confirmed: input.category_change_confirmed,
    });
    if (!assessment.isPurchasable) {
      if (assessment.status === "missing_expiry") {
        return {
          ok: false,
          error: `${policy.label} listings require an expiry or best-before date`,
        };
      }
      if (assessment.status === "past_best_before") {
        return {
          ok: false,
          error: "Best-before date is in the past. Clear Cart does not publish food after its labelled date.",
        };
      }
      return {
        ok: false,
        error: assessment.daysRemaining !== null && assessment.daysRemaining >= 0
          ? "Use-by date is inside the delivery window. The product would expire before cash-on-delivery arrival."
          : "Use-by date cannot be in the past for a new or updated listing",
      };
    }
  }

  return {
    ok: true,
    values: {
      expiry_date: expiryParsed.value,
      date_type: dateType,
      storage_instructions: storage,
      product_condition: condition,
      manufacturing_date: manufacturingParsed.value,
      batch_code: batch,
    },
  };
}

export function cardFreshnessLabel(assessment: ExpiryTransparencyAssessment): string | null {
  if (!assessment.categoryPolicy.expiryRequiredOnCreate && assessment.daysRemaining === null) {
    return null;
  }
  if (assessment.missingExpiry) {
    return assessment.categoryPolicy.expiryRequiredOnCreate ? "Expiry info missing" : null;
  }
  if (assessment.status === "expired") return "Expired";
  if (assessment.status === "past_best_before") return "Past best-before";
  if (assessment.status === "near_expiry") return assessment.remainingShelfLifeLabel;
  if (assessment.status === "approaching") return assessment.remainingShelfLifeLabel;
  const display = formatExpiryDisplayDate(assessment.expiryDate);
  if (!display) return null;
  return `${assessment.dateTypeLabel}: ${display}`;
}

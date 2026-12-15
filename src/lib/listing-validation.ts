import { marketplaceCategories } from "../data/categories.ts";
import { decideExpiryRequirement } from "./food-signals.ts";
import { assessListingQuality, type ListingQualityInput } from "./listing-quality.ts";
import { isAllowedProductImageUrl } from "./product-image.ts";
import { validateExpiryTransparencyFields } from "./expiry-transparency.ts";

const CATEGORY_NAMES = new Set<string>(
  marketplaceCategories.filter((item) => item.slug !== "all").map((item) => item.name),
);

export const LISTING_NAME_MAX = 140;
export const LISTING_DESCRIPTION_MAX = 4_000;

export function validatePublishableListing(
  input: ListingQualityInput & { confirmCategoryChange?: boolean },
): { ok: true } | { ok: false; error: string } {
  const name = input.name.trim();
  const description = input.description.trim();
  const category = input.category.trim();

  if (name.length > LISTING_NAME_MAX) {
    return { ok: false, error: `Product title must be ${LISTING_NAME_MAX} characters or fewer.` };
  }
  if (description.length > LISTING_DESCRIPTION_MAX) {
    return { ok: false, error: `Description must be ${LISTING_DESCRIPTION_MAX} characters or fewer.` };
  }
  if (!CATEGORY_NAMES.has(category)) {
    return { ok: false, error: "Choose a category from the Clear Cart list." };
  }

  const requirement = decideExpiryRequirement({
    name,
    description,
    category,
    categoryChangeConfirmed: input.confirmCategoryChange,
  });
  if (requirement.categoryChangeRequiresConfirmation) {
    return {
      ok: false,
      error: "This name looks like food. Keep a grocery category and add an expiry date, or confirm that the non-food category is intentional.",
    };
  }

  const image = typeof input.image_url === "string" ? input.image_url.trim() : "";
  if (image && !input.hasLocalImageFile && !isAllowedProductImageUrl(image)) {
    return {
      ok: false,
      error: "Use a Clear Cart image upload, or an https image from Unsplash or placehold.co.",
    };
  }

  const quality = assessListingQuality(input);
  if (!quality.readyToPublish) {
    const gap = quality.items.find((item) => item.severity === "required" && !item.ok);
    return { ok: false, error: gap?.detail || quality.summary };
  }

  const expiry = validateExpiryTransparencyFields({
    name,
    description,
    category,
    expiry_date: input.expiry_date,
    date_type: input.date_type,
    storage_instructions: input.storage_instructions,
    product_condition: input.product_condition,
    manufacturing_date: input.manufacturing_date,
    batch_code: input.batch_code,
    category_change_confirmed: input.confirmCategoryChange,
  });
  if (!expiry.ok) return { ok: false, error: expiry.error };
  return { ok: true };
}

export function safeDatabaseError(error: { message?: string } | null, fallback: string): string {
  const message = error?.message || "";
  if (/not sellable|expiry date cleared|selling price must|piece stock|not eligible for sale|not available for purchase/i.test(message)) {
    return message;
  }
  return fallback;
}

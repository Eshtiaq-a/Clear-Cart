import { marketplaceCategories } from "../data/categories.ts";

/** Categories that must carry a dated label. Kept in sync with getCategoryExpiryPolicy. */
export const PERISHABLE_CATEGORIES = new Set([
  "Groceries & Food",
  "Beauty & Personal Care",
  "Baby & Kids",
]);

/**
 * Words that mean the listing is food even if a model suggests another category.
 * Banglish and English grocery names are included so "Atta", "Peyaj", and "Dim"
 * cannot be steered into Electronics to drop the expiry requirement.
 */
const FOOD_SIGNAL =
  /\b(yogurt|yoghurt|curd|doi|milk|dudh|doodh|rice|chal|chaal|chawal|miniket|chinigura|egg|eggs|dim|deem|anda|atta|aata|flour|maida|onion|peyaj|piaj|pyaj|morich|chilli|chili|pepper|lemon|lebu|chicken|murgi|murgir|beef|mutton|mangsho|fish|ilish|hilsa|rui|dal|daal|lentils?|ghee|biscuit|biscut|biskut|cookies?|juice|mango|banana|bread|roti|ruti|noodles?|spice|spices|masala|honey|tea|cha|coffee|chocolate|sugar|chini|salt|lobon|potato|alu|aloo|tomato|vegetable|vegetables|fruit|fruits|grocery|groceries|food|snack|snacks|meat|roshogolla|mishti|sweet|sweets|paneer|butter|cheese|besan|nido|horlicks|cereal|oats|oil|tel|soyabean|soybean)\b/i;

const BEAUTY_NOT_FOOD =
  /\b(serum|lipstick|lip\s+balm|cleanser|moisturizer|moisturiser|sunscreen|shampoo|conditioner|lotion|face\s+wash|skincare|skin\s+care|cosmetic|perfume|deodorant)\b/i;

const KNOWN_CATEGORIES = new Set<string>(
  marketplaceCategories.filter((item) => item.slug !== "all").map((item) => item.name),
);

export function isKnownCategory(category?: string | null): boolean {
  return KNOWN_CATEGORIES.has((category || "").trim());
}

export function hasFoodSignal(text?: string | null): boolean {
  const value = (text || "").trim();
  if (!value) return false;
  if (BEAUTY_NOT_FOOD.test(value) && !/\b(milk|rice|chal|egg|eggs|dim|atta|flour|chicken|murgi|fish|biscuit|juice|bread|yogurt|dudh)\b/i.test(value)) {
    return false;
  }
  return FOOD_SIGNAL.test(value);
}

export type ExpiryRequirement = {
  /** Server decision. A model category alone cannot set this to false. */
  expiryRequired: boolean;
  foodSignal: boolean;
  categoryMismatch: boolean;
  /** Seller must confirm before a food-signalled name is stored as non-food. */
  categoryChangeRequiresConfirmation: boolean;
};

/**
 * Expiry is required when the chosen category is perishable, or when the
 * product text looks like food and the seller has not confirmed a non-food
 * category. Gemini's suggested category is not an input.
 */
export function decideExpiryRequirement(input: {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  categoryChangeConfirmed?: boolean;
}): ExpiryRequirement {
  const category = (input.category || "").trim();
  const foodSignal = hasFoodSignal(`${input.name || ""} ${input.description || ""}`);
  const categoryIsPerishable = PERISHABLE_CATEGORIES.has(category);
  const confirmed = Boolean(input.categoryChangeConfirmed);
  const mismatch = foodSignal && !categoryIsPerishable && isKnownCategory(category);
  const expiryRequired = categoryIsPerishable || (foodSignal && !confirmed);

  return {
    expiryRequired,
    foodSignal,
    categoryMismatch: mismatch && !confirmed,
    categoryChangeRequiresConfirmation: mismatch && !confirmed,
  };
}

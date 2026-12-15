import type { CartItem } from "./demo-commerce";

export const FREE_DELIVERY_THRESHOLD = 5000;
export const SAME_SELLER_BUNDLE_THRESHOLD = 600;
export const SAME_SELLER_MIN_ITEMS = 3;
export const ESTIMATED_DELIVERY_FEE = 80;

export type FulfillmentMethod = "cod" | "pickup";

export type SellerBundleGroup = {
  sellerKey: string;
  sellerName: string;
  sellerId?: string;
  itemCount: number;
  subtotal: number;
  qualifiesForBundleFreeDelivery: boolean;
  amountToFreeBundle: number;
};

export function generatePickupVerificationCode(seed: string): string {
  const clean = seed.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = (clean.slice(0, 6) || "RESCUE").padEnd(6, "7");
  return `PU-${suffix}`;
}

export function formatPickupDeliveryAddress(code: string, note?: string): string {
  const cleanNote = (note ?? "").trim();
  return `[STORE PICKUP · CODE ${code}] ${cleanNote || "Counter collection from verified seller"}`;
}

export function calculateCartTotals(
  items: readonly CartItem[],
  fulfillment: FulfillmentMethod = "cod",
) {
  const lines = items.flatMap((item) => {
    const product = item.product;
    if (!product) return [];
    const unit = product.stock_unit ?? product.stockUnit;
    const raw = Number(item.quantity);
    const quantity = unit === "kg"
      ? Math.round(raw * 100) / 100
      : Math.floor(raw);
    if (!(quantity > 0)) return [];
    return [{ product, quantity }];
  });

  const originalTotal = lines.reduce(
    (sum, line) => sum + line.product.originalPrice * line.quantity,
    0,
  );
  const subtotal = lines.reduce(
    (sum, line) => sum + line.product.currentPrice * line.quantity,
    0,
  );
  const savings = Math.max(0, originalTotal - subtotal);

  // Group lines by seller to encourage hyperlocal same-seller basket bundling
  const groupsMap = new Map<string, SellerBundleGroup>();
  for (const { product, quantity } of lines) {
    const sellerId = product.sellerId ?? undefined;
    const sellerName = product.seller?.name ?? product.brand ?? "Verified Seller";
    const key = sellerId || sellerName;
    const current = groupsMap.get(key) ?? {
      sellerKey: key,
      sellerName,
      sellerId,
      itemCount: 0,
      subtotal: 0,
      qualifiesForBundleFreeDelivery: false,
      amountToFreeBundle: SAME_SELLER_BUNDLE_THRESHOLD,
    };
    current.itemCount += quantity;
    current.subtotal += product.currentPrice * quantity;
    current.qualifiesForBundleFreeDelivery =
      current.subtotal >= SAME_SELLER_BUNDLE_THRESHOLD ||
      current.itemCount >= SAME_SELLER_MIN_ITEMS;
    current.amountToFreeBundle = Math.max(0, SAME_SELLER_BUNDLE_THRESHOLD - current.subtotal);
    groupsMap.set(key, current);
  }

  const sellerBundles = [...groupsMap.values()].sort((a, b) => b.subtotal - a.subtotal);
  const allBundledSingleSeller =
    sellerBundles.length === 1 && sellerBundles[0]!.qualifiesForBundleFreeDelivery;

  const delivery =
    subtotal === 0 ||
    fulfillment === "pickup" ||
    subtotal >= FREE_DELIVERY_THRESHOLD ||
    allBundledSingleSeller
      ? 0
      : ESTIMATED_DELIVERY_FEE;

  return {
    lines,
    uniqueCount: lines.length,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    originalTotal,
    subtotal,
    savings,
    delivery,
    fulfillment,
    allBundledSingleSeller,
    sellerBundles,
    estimatedTotal: subtotal + delivery,
  };
}

import type { Product } from "@/data/products";

export type CartItem = { id: string; cartItemId?: string; quantity: number; product?: Product };

const CART_KEY = "lastcall-cart";
const WISHLIST_KEY = "lastcall-wishlist";
const RECENTLY_VIEWED_KEY = "lastcall-recently-viewed";
const TAB_AUTH_SLOT_KEY = "cc.auth.slot";

function scopedKey(baseKey: string): string {
  if (typeof window === "undefined") return baseKey;
  try {
    const slot = window.sessionStorage.getItem(TAB_AUTH_SLOT_KEY)?.trim();
    if (slot && slot !== "default" && /^slot[0-9a-z_-]{1,16}$/i.test(slot)) {
      return `${baseKey}:${slot}`;
    }
  } catch {
    // Ignore sessionStorage restrictions in private contexts.
  }
  return baseKey;
}

function normalizeProductQuantity(product: Product, quantity: number): number {
  const unit = product.stock_unit ?? product.stockUnit;
  if (unit === "kg") {
    return Math.min(
      product.remainingStock,
      Math.round(Math.max(0.01, quantity) * 100) / 100,
    );
  }
  return Math.max(1, Math.min(Math.floor(product.remainingStock), Math.floor(quantity)));
}

export function getCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(scopedKey(CART_KEY)) ?? "[]");
    if (!Array.isArray(value)) return [];
    const valid: CartItem[] = [];
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const id = (item as { id?: unknown }).id;
      const cartItemId = (item as { cartItemId?: unknown }).cartItemId;
      const quantity = (item as { quantity?: unknown }).quantity;
      if (typeof id !== "string" || typeof quantity !== "number" || !Number.isFinite(quantity)) continue;
      const product = (item as { product?: unknown }).product as Product | undefined;
      if (!product || product.status === "sold-out" || product.remainingStock <= 0) continue;
      const safeQuantity = normalizeProductQuantity(product, quantity);
      if (!(safeQuantity > 0)) continue;
      if (!valid.some((entry) => entry.id === id)) {
        valid.push({
          id,
          cartItemId: typeof cartItemId === "string" ? cartItemId : undefined,
          quantity: safeQuantity,
          product,
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function setCart(items: CartItem[]) {
  if (typeof window === "undefined") return;
  const valid = items.flatMap((item) => {
    if (!item.product || item.product.status === "sold-out" || item.product.remainingStock <= 0) return [];
    const safeQuantity = normalizeProductQuantity(item.product, item.quantity);
    if (!(safeQuantity > 0)) return [];
    return [{
      id: item.id,
      cartItemId: item.cartItemId,
      quantity: safeQuantity,
      product: item.product,
    }];
  });
  window.localStorage.setItem(scopedKey(CART_KEY), JSON.stringify(valid));
  window.dispatchEvent(new Event("lastcall-cart-updated"));
}

export function getWishlist(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(scopedKey(WISHLIST_KEY)) ?? "[]");
    return Array.isArray(value)
      ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))]
      : [];
  } catch {
    return [];
  }
}

export function setWishlist(ids: string[]) {
  if (typeof window === "undefined") return;
  const valid = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))];
  window.localStorage.setItem(scopedKey(WISHLIST_KEY), JSON.stringify(valid));
  window.dispatchEvent(new Event("lastcall-wishlist-updated"));
}

export function getRecentlyViewed(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENTLY_VIEWED_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(id: string) {
  if (typeof window === "undefined") return;
  const next = [id, ...getRecentlyViewed().filter((item) => item !== id)].slice(0, 6);
  window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
}

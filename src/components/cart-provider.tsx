"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getCart, setCart, type CartItem } from "@/lib/demo-commerce";
import type { Product } from "@/data/products";
import { mapProductRow } from "@/lib/map-product";

export type AddItemResult =
  | { ok: true }
  | { ok: false; unauthorized: true }
  | { ok: false; unauthorized?: false; error: string };

type CartContextValue = {
  items: CartItem[];
  uniqueCount: number;
  itemCount: number;
  addItem: (product: Product, quantity?: number) => Promise<AddItemResult>;
  cartError: string;
  updateQuantity: (id: string, quantity: number) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  clearCart: (options?: { syncServer?: boolean }) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [cartError, setCartError] = useState("");

  useEffect(() => {
    const syncCart = () => setItems(getCart());
    const initialSync = window.setTimeout(syncCart, 0);
    window.addEventListener("lastcall-cart-updated", syncCart);
    window.addEventListener("storage", syncCart);
    return () => {
      window.clearTimeout(initialSync);
      window.removeEventListener("lastcall-cart-updated", syncCart);
      window.removeEventListener("storage", syncCart);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadServerCart() {
      try {
        const response = await fetch("/api/cart", { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json();
        if (!Array.isArray(payload)) return;
        const rows = payload as Array<{
          id: string;
          product_id: string;
          quantity: number;
          products: {
            id: string;
            name: string | null;
            description?: string | null;
            category: string | null;
            original_price: number | null;
            discounted_price: number | null;
            stock: number | null;
            stock_unit?: string | null;
            image_url: string | null;
            expiry_date?: string | null;
            date_type?: string | null;
            demand_level?: "low" | "medium" | "high" | null;
            price_floor?: number | null;
            created_at?: string | null;
          } | null;
        }>;
        if (!active) return;
        const serverItems: CartItem[] = rows.flatMap((row) => {
          const source = row.products;
          if (!source) return [];
          const product = mapProductRow(source);
          if (product.status === "sold-out" || product.remainingStock <= 0) return [];
          return [{
            id: product.id,
            cartItemId: row.id,
            quantity: Number(row.quantity),
            product,
          }];
        });
        setItems(serverItems);
        setCart(serverItems);
      } catch (error) {
        console.error("Cart API load error:", error);
      }
    }
    void loadServerCart();
    const onAuthReload = () => {
      void loadServerCart();
    };
    window.addEventListener("clearcart:auth-changed", onAuthReload);
    return () => {
      active = false;
      window.removeEventListener("clearcart:auth-changed", onAuthReload);
    };
  }, []);

  function commit(next: CartItem[]) {
    setItems(next);
    setCart(next);
  }

  async function addItem(product: Product, quantity = 1): Promise<AddItemResult> {
    setCartError("");
    try {
      if (!product.id || product.status === "sold-out" || product.remainingStock <= 0) {
        throw new Error("This product is unavailable.");
      }
      const unit = product.stock_unit ?? product.stockUnit;
      const safeQuantity = unit === "kg"
        ? Math.min(product.remainingStock, Math.round(Math.max(quantity, 0.01) * 100) / 100)
        : Math.max(1, Math.min(product.remainingStock, Math.floor(quantity)));
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: product.id, quantity: safeQuantity }),
      });
      if (!response.ok) {
        if (response.status === 401) {
          setCartError("Please log in to continue.");
          return { ok: false, unauthorized: true };
        }
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to add this product to the cart.");
      }
      const serverItem = await response.json() as { id: string };
      const latest = getCart();
      const existing = latest.find((item) => item.id === product.id);
      const nextQuantity = existing
        ? Math.min(product.remainingStock, existing.quantity + safeQuantity)
        : safeQuantity;
      commit(existing
        ? latest.map((item) => item.id === product.id ? { ...item, cartItemId: serverItem.id, quantity: nextQuantity, product } : item)
        : [...latest, { id: product.id, cartItemId: serverItem.id, quantity: safeQuantity, product }]);
      const { trackProductEvent } = await import("@/lib/product-analytics");
      void trackProductEvent(product.id, "cart_add");
      return { ok: true };
    } catch (error) {
      console.error("Add to cart error:", error);
      const message = error instanceof Error ? error.message : "Unable to add this product to the cart.";
      setCartError(message === "Unauthorized" ? "Please log in to continue." : message);
      return { ok: false, error: message };
    }
  }

  async function updateQuantity(id: string, quantity: number): Promise<void> {
    try {
      const current = getCart().find((item) => item.id === id);
      if (!current?.product) throw new Error("This product is no longer available.");
      const unit = current.product.stock_unit ?? current.product.stockUnit;
      const safeQuantity =
        unit === "kg"
          ? Math.min(current.product.remainingStock, Math.round(Math.max(0.01, quantity) * 100) / 100)
          : Math.max(1, Math.min(Math.floor(current.product.remainingStock), Math.floor(quantity)));
      if (current.cartItemId) {
        const response = await fetch(`/api/cart/${current.cartItemId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quantity: safeQuantity }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error || "Unable to update the cart.");
        }
      }
      commit(getCart().map((item) => item.id === id ? { ...item, quantity: safeQuantity } : item));
    } catch (error) {
      console.error("Update cart quantity error:", error);
      setCartError(error instanceof Error ? error.message : "Unable to update the cart.");
    }
  }

  async function removeItem(id: string): Promise<void> {
    try {
      const current = getCart().find((item) => item.id === id);
      if (current?.cartItemId) {
        const response = await fetch(`/api/cart/${current.cartItemId}`, { method: "DELETE" });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error || "Unable to remove the cart item.");
        }
      }
      commit(getCart().filter((item) => item.id !== id));
    } catch (error) {
      console.error("Remove cart item error:", error);
      setCartError(error instanceof Error ? error.message : "Unable to remove the cart item.");
    }
  }

  function clearCart(options?: { syncServer?: boolean }) {
    commit([]);
    if (options?.syncServer) {
      void fetch("/api/cart", { method: "DELETE" }).catch(() => {});
    }
  }

  const value = {
    items,
    uniqueCount: items.length,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    addItem,
    cartError,
    updateQuantity,
    removeItem,
    clearCart,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}

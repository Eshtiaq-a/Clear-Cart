# Clear Cart Product Data Layer

## Purpose

The marketplace catalog is served by `/api/products` (and `/api/products/[id]`).

**Runtime source of truth (apply these):**

1. Live Supabase tables shaped by [`migrations/001_init.sql`](../migrations/001_init.sql), [`002_checkout.sql`](../migrations/002_checkout.sql), and [`003_checkout_expiry_and_impact.sql`](../migrations/003_checkout_expiry_and_impact.sql)
2. If Supabase is empty, misconfigured, or unreachable → demo seed via [`src/lib/demo-catalog.ts`](../src/lib/demo-catalog.ts) / [`src/data/seed-products.ts`](../src/data/seed-products.ts)

**Not wired by app APIs today:** the richer Phase 3.1 files under [`supabase/migrations/`](../supabase/migrations/). Treat those as a future target schema, not the live contract.

## Shared mapping

Supabase product rows are converted with [`src/lib/map-product.ts`](../src/lib/map-product.ts) (`mapProductRow`) so list, detail, and cart stay consistent.

## Product structure

Products follow `Product` in `src/data/products.ts`.

Important fields:

- `id`, `name`, `description`, `category`
- `currentPrice`, `originalPrice`, `discountPercentage`
- `image`, `brand`, `featured`, `remainingStock`, `status`
- Optional: `nameBn`, `expiryDate` / `expiry_date`, `demand_level`, `price_floor`

Prices are numeric BDT. Display with `productRepository.formatPrice()`.

## Impact metrics

Order impact uses paid price vs original price (prefer `order_items.original_price` snapshot from migration 003; fall back to `products.original_price`).

Home “impact” stats are a **catalog pulse** from currently listed products (not fake hardcoded totals). `/account/impact` uses the signed-in user’s real orders.

## Checkout safety

`place_cod_order()` rejects items whose `expiry_date` is before `current_date + 2` (COD delivery lead). The checkout UI enforces the same rule client-side.

## Frontend guidance

Prefer `/api/products` for browse/wishlist/recently-viewed. Keep `productRepository` for formatting helpers and offline seed utilities only.

<p align="center">
  <img src="docs/assets/lastcall-readme-icon.jpg" alt="LastCall icon" width="120" />
</p>

<h1 align="center">LastCall</h1>

<p align="center">
  <strong>Don't let it expire. Let it reach someone.</strong>
</p>

<p align="center">
  An AI-powered clearance marketplace that turns surplus and near-expiry stock into affordable essentials — built for Bangladesh, starting in Dhaka.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Supabase-Postgres-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Tailwind-4-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind" />
  <img src="https://img.shields.io/badge/License-Private-6A7C77?style=for-the-badge" alt="License" />
</p>

<p align="center">
  <a href="#-what-we-offer"><strong>Features</strong></a> ·
  <a href="#-product-goals"><strong>Goals</strong></a> ·
  <a href="#-how-it-works"><strong>How it works</strong></a> ·
  <a href="#-quick-start"><strong>Quick start</strong></a> ·
  <a href="#-tech-stack"><strong>Tech stack</strong></a>
</p>

---

<p align="center">
  <img src="docs/assets/lastcall-readme-banner.jpg" alt="LastCall marketplace banner" width="100%" />
</p>

## Why LastCall

Every year, shops discard usable food, beauty products, and surplus fashion because there is no trusted channel to clear stock before it expires. At the same time, price-conscious families and students need those same essentials at a fair discount.

**LastCall** connects verified sellers with buyers through one marketplace where:

- expiry clocks create urgency
- AI-assisted pricing recovers value before waste
- shoppers save money on quality goods
- every order tracks real impact

> **Pitch:** Don't dump it — LastCall prices it down before it expires.

---

## Product goals

| Goal | What success looks like |
| --- | --- |
| **Recover seller value** | Near-expiry and surplus inventory sells instead of being written off |
| **Affordable essentials** | Buyers get trusted discounts on food, fashion, beauty, and electronics |
| **Cut waste** | Fewer usable products go to landfill — impact is measured per order |
| **Local-first commerce** | BDT pricing, COD checkout, Dhaka-first delivery windows |
| **Explainable AI** | Sellers understand *why* a discount was suggested — not a black box |

---

## What we offer

<p align="center">
  <img src="docs/assets/lastcall-readme-features.jpg" alt="Buy, Price, Impact feature strip" width="100%" />
</p>

### For shoppers
- Browse clearance deals across groceries, fashion, beauty, electronics, and more
- Live **expiry countdown** and stock signals on every listing
- Cart + **Cash on Delivery** checkout
- Wishlist, recently viewed, and account order history
- Personal **impact** view: items rescued, money saved, waste avoided

### For sellers
- Become-seller onboarding and inventory publishing
- **Piece or kg** stock units for fashion vs food
- Explainable **suggested pricing** based on expiry, stock, and demand
- **Price floor** so discounts never go below your minimum
- **Risk alerts** for stock likely to go unsold before expiry

### Platform intelligence
- Rule-based dynamic pricing engine (Phase 1 AI)
- Embedding-powered similar-product recommendations
- Checkout blocks items that would expire before estimated delivery
- Demo seed catalog so judges always see a working marketplace

---

## How it works

```mermaid
flowchart LR
  Seller[Seller lists surplus stock] --> Pricing[Expiry-aware pricing engine]
  Pricing --> Catalog[Marketplace catalog]
  Catalog --> Buyer[Buyer shops with countdown]
  Buyer --> Checkout[COD checkout with expiry safety]
  Checkout --> Impact[Impact metrics update]
```

1. **Seller lists** quantity, original price, expiry, demand, and optional price floor  
2. **Engine suggests** a discount curve as expiry approaches  
3. **Buyers discover** deals with countdown + stock units  
4. **Checkout** rejects items that expire before delivery  
5. **Impact** records savings and waste avoided  

### Suggested price (simple rules)

| Days to expiry | Base discount |
| --- | --- |
| 0–2 days | 40% |
| 3–7 days | 25% |
| 7+ days | 10% |

Then adjust for high stock / demand, clamp to max 80% off, and **never go below the seller’s price floor**.

---

## Screens & surfaces

| Surface | Route | Purpose |
| --- | --- | --- |
| Marketplace home | `/` | Featured deals, flash section, live impact pulse |
| Search & categories | `/search`, `/category/[slug]` | Filter and discover |
| Product detail | `/product/[id]` | Countdown, pricing reasons, add to cart |
| Cart & checkout | `/cart`, `/checkout` | COD with expiry safety |
| Seller workspace | `/seller` | Inventory, pricing, risk alerts |
| Account impact | `/account/impact` | Real order-based impact |

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | **Next.js 16** (App Router) · **React 19** · **Tailwind CSS 4** |
| Backend | Next.js Route Handlers |
| Auth & DB | **Supabase** Auth + Postgres + RLS |
| Pricing AI | TypeScript rule engine (`src/lib/pricing.ts`) |
| Recommendations | Transformers.js embeddings (`all-MiniLM-L6-v2`) |
| Payments (now) | Cash on Delivery |
| Payments (next) | bKash · Nagad |

---

## Quick start

### 1. Clone & install

```bash
git clone https://github.com/Eshtiaq-a/Clear-Cut-.git
cd Clear-Cut-
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Fill in:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

### 3. Apply SQL migrations (Supabase SQL Editor)

Run in order:

1. `migrations/001_init.sql`
2. `migrations/002_checkout.sql`
3. `migrations/003_checkout_expiry_and_impact.sql`
4. `migrations/004_stock_unit.sql`
5. `migrations/005_seller_product_fixes.sql` (profile update grants + product photo storage)

### 4. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Useful scripts

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Demo tip for judges

If Supabase is empty or offline, the catalog **automatically falls back** to a 22-product seed set with fresh near-expiry dates — so the countdown, pricing, and marketplace story still demo cleanly.

---

## Project structure

```text
src/
  app/                 # Pages + API routes
  components/          # Marketplace, seller, cart UI
  lib/                 # Pricing, expiry, impact, stock units, embeddings
  data/                # Seed catalog + categories
migrations/            # Runtime Postgres migrations (source of truth)
docs/                  # Architecture notes + README assets
```

---

## Roadmap

| Phase | Focus |
| --- | --- |
| **Now** | Clearance MVP · expiry pricing · COD · seller risk · impact |
| **Next** | bKash / Nagad · Bangla UI · verified sellers · addresses |
| **Later** | Medicine (DGDA path) · NGO donations · demand ML · Gemini listing help |

---

## Team

Built at **East West University, Bangladesh** for hackathon and pilot deployment in Dhaka.

---

## License

Private repository — all rights reserved by the LastCall team.

---

<p align="center">
  <sub>Built with urgency for the things that still have a second chance.</sub><br />
  <strong>LastCall — don't let it expire.</strong>
</p>

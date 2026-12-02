<h1 align="center">Clear Cut</h1>

<p align="center">
  <strong>Don't let it expire. Let it reach someone.</strong><br />
  An AI-assisted clearance marketplace for surplus and near-expiry products — built for Bangladesh.
</p>

<p align="center">
  <a href="https://clear-cut-seven.vercel.app"><img src="https://img.shields.io/badge/Live_Demo-clear--cut--seven.vercel.app-0e5c4e?style=for-the-badge" alt="Live demo" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Supabase-Auth_%2B_Postgres-3FCF8E?logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Gemini-AI-4285F4?logo=google&logoColor=white" alt="Gemini" />
  <img src="https://img.shields.io/badge/Deployed_on-Vercel-000000?logo=vercel&logoColor=white" alt="Vercel" />
</p>

<p align="center">
  <img src="docs/assets/clearcut-readme-banner.jpg" alt="Clear Cut product catalog collage" width="100%" />
</p>

<p align="center"><em>Real product imagery from the Clear Cut catalog</em></p>

---

## Overview

Every day, shops and brands are left with surplus stock and products approaching expiry. Much of it is discarded — while shoppers still struggle with full-price essentials.

**Clear Cut** connects verified sellers with customers looking for fair discounts on quality goods before they go to waste. Sellers list surplus inventory. Shoppers save money. Less product ends up as waste.

| For shoppers | For sellers | For operators |
| --- | --- | --- |
| Discounted surplus & near-expiry finds | Fast listing with AI assist | Full marketplace admin panel |
| Live expiry countdown | Sales & product analytics | Seller application approval |
| Cart + Cash on Delivery (COD) | Risk alerts for aging stock | User suspend / ban / roles |
| Personal impact stats | Piece or kg stock units | Revenue & order dashboards |

---

## Catalog preview

<p align="center">
  <img src="docs/assets/readme/yogurt.jpg" alt="Premium Greek Yogurt" width="24%" />
  <img src="docs/assets/readme/bread.jpg" alt="Artisan Brown Bread" width="24%" />
  <img src="docs/assets/readme/strawberries.jpg" alt="Organic Fresh Strawberries" width="24%" />
  <img src="docs/assets/readme/tshirt.jpg" alt="Classic Cotton T-Shirt" width="24%" />
</p>
<p align="center">
  <img src="docs/assets/readme/sneakers.jpg" alt="Running Sneakers" width="24%" />
  <img src="docs/assets/readme/coffee.jpg" alt="Ceramic Pour-Over Coffee Set" width="24%" />
  <img src="docs/assets/readme/phone.jpg" alt="Smartphone clearance" width="24%" />
  <img src="docs/assets/readme/laptop.jpg" alt="Laptop clearance" width="24%" />
</p>

---

## Features

### Marketplace
- Product browsing, search, categories, wishlist, and cart
- Expiry-aware pricing signals and live countdown timers
- Cash on Delivery checkout for Dhaka-first delivery
- Impact tracking: items rescued, money saved, waste avoided (FAO-based CO₂ estimates)

### Seller workspace
- Apply to sell → admin review → approved seller dashboard
- Create listings with photo upload and stock units (`piece` / `kg`)
- **AI Listing Assistant** (Gemini) drafts description, category, and demand notes
- **AI price fairness** checks discounts against an expiry-aware pricing curve
- Sales analytics, per-product performance, and urgency / risk alerts

### Admin control panel
- Live overview: revenue, orders, customers, sellers, stock health, charts
- Date filters: Today · 7d · 30d · 90d · Year · Custom range
- User management: search, suspend / ban / restore, flags, internal notes
- Seller application approval and product archive / restore
- Super Admin–only admin team management
- Order status updates and audit activity

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Backend / Auth / DB | Supabase (Auth, Postgres, RLS, RPCs) |
| AI | Google Gemini (+ local pricing fallback) |
| Hosting | Vercel |

---

## Project structure

```text
src/
  app/                 # Routes: shop, seller, admin, auth, APIs
  components/          # UI for marketplace, seller, admin
  lib/                 # Authz, pricing, AI, analytics helpers
  data/                # Seed / demo catalog
migrations/            # Ordered SQL migrations for Supabase
docs/                  # Admin setup, architecture notes, assets
scripts/               # Admin bootstrap & utilities
```

---

## Getting started

### Prerequisites
- Node.js 20+
- A Supabase project
- (Optional) Gemini API key for richer AI listing assist

### 1. Clone & install

```bash
git clone https://github.com/Eshtiaq-a/Clear-Cut-.git
cd Clear-Cut-
npm install
cp .env.example .env.local
```

### 2. Configure environment

Edit `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key   # server-only
GEMINI_API_KEY=your_gemini_key                    # optional
```

> Never expose `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` with a `NEXT_PUBLIC_` prefix.

### 3. Apply database migrations

In the **Supabase SQL Editor**, run the files in `migrations/` **in order**:

`001` → `002` → `003` → `004` → `005` → `006` → `007` → `008` → `009` → `010`

### 4. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Useful commands

```bash
npm run typecheck
npm test
npm run bootstrap:admin -- you@example.com
```

Admin setup details: [`docs/ADMIN.md`](docs/ADMIN.md)

---

## Roles

| Role | Access |
| --- | --- |
| **Customer** | Shop, cart, COD checkout, wishlist, impact |
| **Seller** | Approved sellers manage listings & analytics |
| **Admin** | Marketplace ops: users, applications, products, orders |
| **Super Admin** | Everything Admin can do + promote / revoke admins |

The first Super Admin is provisioned securely via SQL or `scripts/bootstrap-admin.ts` — there is no public “register as admin” path.

---

## Live demo

**Production:** [https://clear-cut-seven.vercel.app](https://clear-cut-seven.vercel.app)

---

## Team

**Carpe Diem** · East West University, Bangladesh

---

## License

Private — all rights reserved by the Carpe Diem team.

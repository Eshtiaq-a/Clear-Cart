<h1 align="center">Clear Cart</h1>

<p align="center">
  <strong>Don't let it expire. Let it reach someone.</strong><br />
  An AI-assisted clearance marketplace for surplus and near-expiry products — built for Bangladesh.
</p>

<p align="center">
  <a href="https://www.clearcart.live"><img src="https://img.shields.io/badge/Live_Demo-www.clearcart.live-0e5c4e?style=for-the-badge" alt="Live demo" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Supabase-Auth_%2B_Postgres-3FCF8E?logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/NVIDIA%20NIM-AI-76B900?logo=nvidia&logoColor=white" alt="NVIDIA NIM" />
  <img src="https://img.shields.io/badge/Gemini-fallback-4285F4?logo=google&logoColor=white" alt="Gemini fallback" />
  <img src="https://img.shields.io/badge/Deployed_on-Vercel-000000?logo=vercel&logoColor=white" alt="Vercel" />
</p>

---

## Homepage

The storefront opens on a focused first viewport: brand, one clear promise, search, and a path into the catalog.

<p align="center">
  <img src="docs/assets/clearcut-home.png" alt="Clear Cart homepage" width="100%" />
</p>

**What shoppers see first**
- Brand: **Clear Cart**
- Promise: rescue good surplus / near-expiry products before they go to waste
- Search for fresh finds, plus trust signals (verified sellers, simple returns, less waste)
- Browse categories and featured deals below the fold

---

## Product page — what you see and why

Opening a product is designed for a fast, confident purchase decision — especially when expiry or limited stock matters.

<p align="center">
  <img src="docs/assets/clearcut-product.png" alt="Clear Cart product detail page" width="100%" />
</p>

| On the page | Why it’s there |
| --- | --- |
| **Product gallery** | Shows the real item clearly before buying |
| **Verified seller badge** | Builds trust — sellers are reviewed before they can sell |
| **Discounted price + original price** | Makes the savings obvious in BDT |
| **Live expiry countdown** | Near-expiry items need urgency without hiding the date |
| **Stock / availability** | Prevents overselling; supports piece or kg units |
| **“Why this price?”** | Explains the clearance logic in plain language |
| **Estimated CO₂ / waste impact** | Illustrative food-waste estimate for grocery listings (not certified) |
| **AI price fairness** | Helps shoppers judge whether the discount is reasonable |
| **Quantity + Add to cart + Wishlist** | Core purchase actions |
| **Related products / recently viewed** | Helps discovery without leaving the shopping flow |

Checkout is **Cash on Delivery (COD)** for a Dhaka-first experience.

---

## Features

### For shoppers
- Browse, search, categories, wishlist, and cart
- Expiry countdowns on cards and product pages
- Clearance pricing with savings callouts
- Personal impact stats from completed orders (units, savings, estimated food-waste figures)

### For sellers
- Apply to sell, then manage listings from the seller workspace
- Photo upload and stock units (`piece` / `kg`)
- AI listing assistant for description, category, and demand notes
- AI price fairness guidance against an expiry-aware pricing curve
- Sales analytics, product performance, and aging-stock risk alerts

### For marketplace operators
- Overview dashboards with real metrics and charts
- Seller application review
- Catalog moderation and order status updates
- Account controls for marketplace safety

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

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Backend / Auth / DB | Supabase (Auth, Postgres, RLS) |
| AI | NVIDIA NIM, then Google Gemini, then local pricing rules |
| Hosting | Vercel |

---

## Getting started

```bash
git clone https://github.com/Eshtiaq-a/Clear-Cart.git
cd Clear-Cart
npm install
cp .env.example .env.local
npm run dev
```

Fill `.env.local` with your public Supabase URL and anon key (see `.env.example`).  
Open [http://localhost:3000](http://localhost:3000).

### AI provider

Listing assist, price-fairness narration, and product recognition try providers in this order:

1. **NVIDIA NIM** when `NVIDIA_API_KEY` is set (keys start with `nvapi-`). OpenAI-compatible base URL `https://integrate.api.nvidia.com/v1`.
2. **Gemini** when `GEMINI_API_KEY` is set and NIM is unset or fails.
3. **Local rules** when neither key is set. The app still lists, prices, and publishes.

Set the key in **Vercel → Project Settings → Environment Variables** for **Production** and **Preview**, and in `.env.local` locally. Optional model overrides: `NVIDIA_TEXT_MODEL` (default `nvidia/nemotron-3-ultra-550b-a55b`) and `NVIDIA_VISION_MODEL` (default `nvidia/nemotron-3.5-super-vl-120b-a12b`). The older `meta/llama-3.3-70b-instruct` and `meta/llama-3.2-90b-vision-instruct` ids are retired on NIM. These names must not use the `NEXT_PUBLIC_` prefix.

`GET /api/ai/status` reports the active provider and model ids. It never returns the key. With no keys the `provider` field is `rules`.

```bash
npm run typecheck
npm test
```

---

## Live demo

**Production:** [https://www.clearcart.live](https://www.clearcart.live)

---

## Team

**Carpe Diem team**

---

## License

Private — all rights reserved by the Carpe Diem team.

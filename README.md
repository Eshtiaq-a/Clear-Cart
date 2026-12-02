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

---

## Homepage

The storefront opens on a focused first viewport: brand, one clear promise, search, and a path into the catalog.

<p align="center">
  <img src="docs/assets/clearcut-home.png" alt="Clear Cut homepage" width="100%" />
</p>

**What shoppers see first**
- Brand: **Clear Cut**
- Promise: rescue good surplus / near-expiry products before they go to waste
- Search for fresh finds, plus trust signals (verified sellers, simple returns, less waste)
- Browse categories and featured deals below the fold

---

## Product page — what you see and why

Opening a product is designed for a fast, confident purchase decision — especially when expiry or limited stock matters.

<p align="center">
  <img src="docs/assets/clearcut-product.png" alt="Clear Cut product detail page" width="100%" />
</p>

| On the page | Why it’s there |
| --- | --- |
| **Product gallery** | Shows the real item clearly before buying |
| **Verified seller badge** | Builds trust — sellers are reviewed before they can sell |
| **Discounted price + original price** | Makes the savings obvious in BDT |
| **Live expiry countdown** | Near-expiry items need urgency without hiding the date |
| **Stock / availability** | Prevents overselling; supports piece or kg units |
| **“Why this price?”** | Explains the clearance logic in plain language |
| **CO₂ / waste impact** | Shows the environmental upside of buying rescued goods |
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
- Personal impact stats (items rescued, money saved, waste avoided)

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
| AI | Google Gemini (+ local pricing fallback) |
| Hosting | Vercel |

---

## Getting started

```bash
git clone https://github.com/Eshtiaq-a/Clear-Cut-.git
cd Clear-Cut-
npm install
cp .env.example .env.local
<<<<<<< HEAD
=======
```


### 2. Run locally

```bash
>>>>>>> 80eb9e1a5a196548ab83fff005637d1be59758be
npm run dev
```

Fill `.env.local` with your Supabase public URL and anon key (see `.env.example`).  
Open [http://localhost:3000](http://localhost:3000).

```bash
npm run typecheck
npm test
```

---

## Live demo

**Production:** [https://clear-cut-seven.vercel.app](https://clear-cut-seven.vercel.app)

---

## Team

**Carpe Diem team**

---

## License

Private — all rights reserved by the Carpe Diem team.

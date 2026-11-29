<p align="center">
  <img src="docs/assets/lastcall-readme-icon.jpg" alt="LastCall icon" width="96" />
</p>

<h1 align="center">Clear Cart</h1>

<p align="center">
  <strong>Don't let it expire. Let it reach someone.</strong><br />
  AI-powered clearance marketplace for surplus and near-expiry products — built for Bangladesh.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Gemini-AI-4285F4?logo=google&logoColor=white" alt="Gemini" />
</p>

<p align="center">
  <img src="docs/assets/lastcall-readme-banner.jpg" alt="LastCall banner" width="100%" />
</p>

## What it is

LastCall helps sellers clear near-expiry and surplus stock before it becomes waste, and helps shoppers buy quality essentials at a fair discount (BDT, Dhaka-first, Cash on Delivery).

## Features

- Marketplace with expiry countdown, stock units (piece / kg), cart, and COD checkout  
- Seller workspace with risk alerts and photo upload  
- **AI listing assistant** (Gemini) — drafts description, category, and demand  
- **AI price fairness** — checks discounts against an expiry-aware pricing curve  
- Impact tracking — items rescued, money saved, waste avoided  

## Tech stack

Next.js 16 · React 19 · Tailwind CSS 4 · Supabase (Auth + Postgres) · Google Gemini

## Quick start

```bash
git clone https://github.com/Eshtiaq-a/Clear-Cut-.git
cd Clear-Cut-
npm install
cp .env.example .env.local
```

Set in `.env.local` (and on Vercel for production):

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
GEMINI_API_KEY=
```

Run SQL migrations `001` → `005` from `migrations/` in the Supabase SQL Editor, then:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Team

East West University, Bangladesh

## License

Private — all rights reserved by the LastCall team.

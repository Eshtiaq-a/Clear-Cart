# Migration 011 — Expiry Transparency

## What this migration does
Adds nullable columns on `public.products`:
- `date_type` (`best_before` | `use_by`)
- `storage_instructions`
- `product_condition`
- `manufacturing_date`
- `batch_code`

Plus check constraints and indexes. **No drops. No updates of existing rows. No invented dates.**

## Safe to apply
Yes for additive rollout. Existing `expiry_date` values remain unchanged. `date_type` null keeps legacy purchase-blocking behavior for past dates.

## How to apply (Supabase SQL editor or psql)
1. Open the Clear Cart Supabase project.
2. Run the contents of `migrations/011_expiry_transparency.sql`.
3. Confirm columns exist: `\d public.products` or Table Editor.
4. Redeploy / soft-refresh the Next.js app.

## App compatibility before migration
The application falls back to legacy selects/updates when transparency columns are missing, so code can ship before the SQL is applied. Full seller create/update of the new fields requires the migration.

## Rollback
Documented at the bottom of `011_expiry_transparency.sql`. Only use if absolutely necessary; dropping columns discards newly entered transparency data.
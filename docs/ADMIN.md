# Admin + seller approval setup

## 1. Apply the migration

In the Supabase SQL Editor, run:

`migrations/008_admin_seller_applications.sql`

This adds:

- `profiles.is_admin`
- privilege protection for `is_admin` / `is_seller`
- `seller_applications`
- `admin_audit_logs`
- soft-delete column `products.deleted_at`
- review / soft-delete RPCs

## 2. Provision the first admin (secure)

1. Sign up / log in once with the trusted operator email in the normal app.
2. Set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (server-only).
3. Run:

```bash
npx tsx --env-file=.env.local scripts/bootstrap-admin.ts you@example.com
```

Or in SQL Editor (as database owner / service role):

```sql
select public.bootstrap_admin_by_email('you@example.com');
```

There is **no** public endpoint to create admins.

## 3. Workflow

1. Customer opens **Apply to sell** (`/seller`) and submits an application.
2. Admin opens `/admin` → **Seller applications** → Approve or Reject.
3. Approval sets `profiles.is_seller = true` and unlocks the seller dashboard.
4. Rejection keeps the user as a customer and stores a rejection reason.

## 4. Environment

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...   # server-only; used for bootstrap + full admin order reads
```

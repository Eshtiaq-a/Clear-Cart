-- Expiry Transparency System (Phase 2 Task 2)
-- Additive only: nullable columns, no backfill of invented dates, no drops.
-- Preserves all existing product rows. Existing expiry_date values are unchanged.
-- date_type null = legacy / unspecified (app treats past dates as ineligible for sale,
-- matching pre-existing commerce behavior).

alter table public.products
  add column if not exists date_type text,
  add column if not exists storage_instructions text,
  add column if not exists product_condition text,
  add column if not exists manufacturing_date date,
  add column if not exists batch_code text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_date_type_valid'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_date_type_valid
      check (date_type is null or date_type in ('best_before', 'use_by'));
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_product_condition_valid'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_product_condition_valid
      check (
        product_condition is null
        or product_condition in (
          'new',
          'like_new',
          'good',
          'fair',
          'packaging_damaged'
        )
      );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_manufacturing_before_expiry'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_manufacturing_before_expiry
      check (
        manufacturing_date is null
        or expiry_date is null
        or manufacturing_date <= expiry_date
      );
  end if;
end
$$;

create index if not exists products_expiry_date_idx
  on public.products (expiry_date)
  where deleted_at is null;

create index if not exists products_date_type_idx
  on public.products (date_type)
  where deleted_at is null and date_type is not null;

comment on column public.products.date_type is
  'best_before (quality) or use_by (safety). Null = legacy unspecified.';
comment on column public.products.storage_instructions is
  'Seller-provided storage guidance shown to customers.';
comment on column public.products.product_condition is
  'Physical/listing condition: new, like_new, good, fair, packaging_damaged.';
comment on column public.products.manufacturing_date is
  'Optional production/manufacturing date (must be on or before expiry_date).';
comment on column public.products.batch_code is
  'Optional batch or lot identifier.';

-- Rollback notes (manual; do not run casually on production):
-- alter table public.products drop constraint if exists products_manufacturing_before_expiry;
-- alter table public.products drop constraint if exists products_product_condition_valid;
-- alter table public.products drop constraint if exists products_date_type_valid;
-- drop index if exists products_date_type_idx;
-- drop index if exists products_expiry_date_idx;
-- alter table public.products
--   drop column if exists batch_code,
--   drop column if exists manufacturing_date,
--   drop column if exists product_condition,
--   drop column if exists storage_instructions,
--   drop column if exists date_type;

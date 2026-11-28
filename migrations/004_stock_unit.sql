-- Allow sellers to list stock in pieces or kilograms.

alter table public.products
  add column if not exists stock_unit text not null default 'piece';

alter table public.products
  alter column stock type numeric using stock::numeric;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'products_stock_nonnegative'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products drop constraint products_stock_nonnegative;
  end if;

  alter table public.products
    add constraint products_stock_nonnegative check (stock >= 0);

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_stock_unit_valid'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_stock_unit_valid
        check (stock_unit in ('piece', 'kg'));
  end if;
end
$$;

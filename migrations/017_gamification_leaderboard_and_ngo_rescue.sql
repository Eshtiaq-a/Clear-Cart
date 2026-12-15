-- Migration 017: Shopper Gamification Rank Tiers, Community Rescue Leaderboard,
-- and Verified NGO / Community Kitchen Surplus Redistribution.
-- Apply after migrations/016_retention_features.sql.
-- Note: Application APIs degrade gracefully when this migration has not yet been applied.

-- 1. Persist gamification XP and tier on profiles (auto-synced from completed orders).
alter table public.profiles
  add column if not exists rescue_xp integer not null default 0,
  add column if not exists rescue_tier text not null default 'seedling',
  add column if not exists rescued_units_count numeric(12, 2) not null default 0,
  add column if not exists rescued_co2e_kg numeric(12, 2) not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_rescue_tier_valid'
  ) then
    alter table public.profiles
      add constraint profiles_rescue_tier_valid
      check (rescue_tier in ('seedling', 'ranger', 'champion', 'legend'));
  end if;
end $$;

create or replace function public.tier_from_rescue_xp(p_xp integer)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_xp, 0) >= 1200 then 'legend'
    when coalesce(p_xp, 0) >= 500 then 'champion'
    when coalesce(p_xp, 0) >= 150 then 'ranger'
    else 'seedling'
  end;
$$;

create or replace function public.recompute_profile_rescue_stats(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_orders integer := 0;
  v_units numeric(12, 2) := 0;
  v_waste_kg numeric(12, 2) := 0;
  v_co2e_kg numeric(12, 2) := 0;
  v_xp integer := 0;
begin
  if p_user_id is null then
    return;
  end if;

  select
    count(distinct o.id),
    coalesce(sum(oi.quantity), 0),
    coalesce(
      sum(
        case
          when p.category = 'Groceries & Food' then
            case
              when coalesce(p.stock_unit, 'piece') = 'kg' then oi.quantity
              else oi.quantity * 0.5
            end
          else 0
        end
      ),
      0
    )
  into v_orders, v_units, v_waste_kg
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  left join public.products p on p.id = oi.product_id
  where o.user_id = p_user_id
    and o.status in ('confirmed', 'delivered');

  v_co2e_kg := round(v_waste_kg * 2.5, 2);
  v_xp := round(v_units * 25 + v_co2e_kg * 10 + v_orders * 30)::integer;

  update public.profiles
  set rescue_xp = greatest(0, v_xp),
      rescue_tier = public.tier_from_rescue_xp(greatest(0, v_xp)),
      rescued_units_count = greatest(0, v_units),
      rescued_co2e_kg = greatest(0, v_co2e_kg)
  where id = p_user_id;
end;
$$;

revoke all on function public.recompute_profile_rescue_stats(uuid) from public;

create or replace function public.trg_orders_sync_rescue_gamification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    perform public.recompute_profile_rescue_stats(old.user_id);
    return old;
  end if;
  perform public.recompute_profile_rescue_stats(new.user_id);
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    perform public.recompute_profile_rescue_stats(old.user_id);
  end if;
  return new;
end;
$$;

drop trigger if exists orders_sync_rescue_gamification on public.orders;
create trigger orders_sync_rescue_gamification
after insert or update of status or delete on public.orders
for each row execute function public.trg_orders_sync_rescue_gamification();

-- Backfill existing buyer profiles from historical confirmed/delivered orders.
do $$
declare
  r record;
begin
  for r in (
    select distinct user_id
    from public.orders
    where user_id is not null
      and status in ('confirmed', 'delivered')
  ) loop
    perform public.recompute_profile_rescue_stats(r.user_id);
  end loop;
end $$;

create index if not exists profiles_rescue_xp_idx
  on public.profiles (rescue_xp desc)
  where account_status = 'active' and rescue_xp > 0;

-- 2. Privacy-safe public leaderboard RPC (masks full names, never exposes email/UUID/phone).
create or replace function public.get_community_rescue_leaderboard(p_limit integer default 10)
returns table (
  rank_position integer,
  alias text,
  rescue_xp integer,
  rescue_tier text,
  rescued_units numeric,
  rescued_co2e_kg numeric
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    row_number() over (order by pr.rescue_xp desc, pr.created_at asc)::integer as rank_position,
    case
      when coalesce(btrim(pr.full_name), '') = '' then 'Dhaka Rescuer #' || substr(md5(pr.id::text), 1, 4)
      else split_part(btrim(pr.full_name), ' ', 1) ||
           case
             when split_part(btrim(pr.full_name), ' ', 2) <> ''
               then ' ' || left(split_part(btrim(pr.full_name), ' ', 2), 1) || '.'
             else ''
           end
    end as alias,
    pr.rescue_xp,
    pr.rescue_tier,
    pr.rescued_units_count as rescued_units,
    pr.rescued_co2e_kg
  from public.profiles pr
  where coalesce(pr.account_status, 'active') = 'active'
    and pr.rescue_xp > 0
  order by pr.rescue_xp desc, pr.created_at asc
  limit least(greatest(coalesce(p_limit, 10), 1), 25);
$$;

revoke all on function public.get_community_rescue_leaderboard(integer) from public;
grant execute on function public.get_community_rescue_leaderboard(integer) to anon, authenticated;

-- 3. Verified NGO / Community Kitchen Surplus Redistribution Pledges.
create table if not exists public.ngo_rescue_pledges (
  id uuid primary key default gen_random_uuid(),
  receipt_code text not null unique,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  product_name text not null,
  partner_ngo text not null,
  quantity numeric(12, 2) not null check (quantity > 0),
  stock_unit text not null default 'piece' check (stock_unit in ('piece', 'kg')),
  estimated_co2e_kg numeric(12, 2) not null default 0,
  pickup_window text not null,
  status text not null default 'pledged' check (status in ('pledged', 'collected', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists ngo_rescue_pledges_seller_idx
  on public.ngo_rescue_pledges (seller_id, created_at desc);

alter table public.ngo_rescue_pledges enable row level security;

drop policy if exists ngo_rescue_pledges_seller_select on public.ngo_rescue_pledges;
create policy ngo_rescue_pledges_seller_select
on public.ngo_rescue_pledges for select
to authenticated
using (seller_id = auth.uid());

grant select on public.ngo_rescue_pledges to authenticated;

create or replace function public.pledge_surplus_to_ngo(
  p_product_id uuid,
  p_quantity numeric,
  p_partner_ngo text,
  p_pickup_window text default 'Same-day evening collection (6 PM – 9 PM)'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller uuid := auth.uid();
  v_today date := (timezone('Asia/Dhaka', now()))::date;
  v_prod record;
  v_unit text;
  v_waste_kg numeric;
  v_co2e numeric;
  v_receipt text;
  v_pledge_id uuid;
begin
  if v_seller is null then
    raise exception 'Unauthorized';
  end if;

  select id, seller_id, name, category, stock, stock_unit, expiry_date, deleted_at
  into v_prod
  from public.products
  where id = p_product_id
  for update;

  if v_prod.id is null or v_prod.deleted_at is not null then
    raise exception 'Product not found';
  end if;
  if v_prod.seller_id <> v_seller then
    raise exception 'Forbidden';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > v_prod.stock then
    raise exception 'Pledge quantity must be between 1 and available stock';
  end if;
  if v_prod.expiry_date is not null and v_prod.expiry_date < v_today then
    raise exception 'Expired products cannot be donated under Bangladesh Food Safety Act 2013 (§29)';
  end if;

  v_unit := coalesce(v_prod.stock_unit, 'piece');
  if v_unit = 'piece' and p_quantity <> trunc(p_quantity) then
    raise exception 'Piece donations must be a whole number';
  end if;

  update public.products
  set stock = greatest(0, v_prod.stock - p_quantity)
  where id = p_product_id;

  v_waste_kg := case
    when v_prod.category = 'Groceries & Food' then
      case when v_unit = 'kg' then p_quantity else p_quantity * 0.5 end
    else 0
  end;
  v_co2e := round(v_waste_kg * 2.5, 2);
  v_receipt := 'NGO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.ngo_rescue_pledges (
    receipt_code,
    seller_id,
    product_id,
    product_name,
    partner_ngo,
    quantity,
    stock_unit,
    estimated_co2e_kg,
    pickup_window
  )
  values (
    v_receipt,
    v_seller,
    p_product_id,
    v_prod.name,
    btrim(coalesce(p_partner_ngo, 'Verified Dhaka Community Kitchen')),
    p_quantity,
    v_unit,
    v_co2e,
    btrim(coalesce(p_pickup_window, 'Same-day evening collection (6 PM – 9 PM)'))
  )
  returning id into v_pledge_id;

  return jsonb_build_object(
    'id', v_pledge_id,
    'receipt_code', v_receipt,
    'remaining_stock', greatest(0, v_prod.stock - p_quantity),
    'estimated_co2e_kg', v_co2e
  );
end;
$$;

revoke all on function public.pledge_surplus_to_ngo(uuid, numeric, text, text) from public;
grant execute on function public.pledge_surplus_to_ngo(uuid, numeric, text, text) to authenticated;

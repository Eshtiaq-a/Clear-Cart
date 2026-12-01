-- Product funnel events for seller per-product analytics (views + cart adds).

create table if not exists public.product_events (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  event_type text not null,
  visitor_key text not null,
  user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint product_events_type_valid check (event_type in ('view', 'cart_add')),
  constraint product_events_visitor_key_nonempty check (length(trim(visitor_key)) > 0)
);

create index if not exists product_events_product_created_idx
  on public.product_events (product_id, created_at desc);

create index if not exists product_events_product_type_idx
  on public.product_events (product_id, event_type, created_at desc);

alter table public.product_events enable row level security;

drop policy if exists product_events_insert_public on public.product_events;
create policy product_events_insert_public
on public.product_events for insert
to anon, authenticated
with check (
  exists (select 1 from public.products p where p.id = product_id)
  and event_type in ('view', 'cart_add')
  and length(trim(visitor_key)) > 0
);

drop policy if exists product_events_seller_select on public.product_events;
create policy product_events_seller_select
on public.product_events for select
to authenticated
using (
  exists (
    select 1
    from public.products p
    where p.id = product_events.product_id
      and p.seller_id = auth.uid()
  )
);

grant select, insert on public.product_events to authenticated;
grant insert on public.product_events to anon;

create or replace function public.get_product_seller_analytics(
  p_product_id uuid,
  p_days integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  v_start timestamptz := timezone('utc', now()) - make_interval(days => v_days);
  v_product record;
begin
  if v_user_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  select p.id, p.name, p.category, p.image_url, p.seller_id
  into v_product
  from public.products p
  where p.id = p_product_id;

  if v_product.id is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  if v_product.seller_id is distinct from v_user_id then
    raise exception 'Seller access required' using errcode = '42501';
  end if;

  return (
    with event_stats as (
      select
        count(*) filter (where event_type = 'view')::integer as visits,
        count(distinct visitor_key) filter (where event_type = 'view')::integer as unique_visitors,
        count(*) filter (where event_type = 'cart_add')::integer as cart_adds,
        count(distinct visitor_key) filter (where event_type = 'cart_add')::integer as unique_cart_adds
      from public.product_events
      where product_id = p_product_id
        and created_at >= v_start
    ),
    sales as (
      select
        coalesce(sum(oi.quantity), 0)::numeric as units_sold,
        coalesce(sum(oi.quantity * oi.price), 0)::numeric as revenue,
        count(distinct oi.order_id)::integer as orders
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.product_id = p_product_id
        and o.created_at >= v_start
    )
    select jsonb_build_object(
      'product', jsonb_build_object(
        'id', v_product.id,
        'name', coalesce(v_product.name, 'Product'),
        'category', coalesce(v_product.category, ''),
        'image_url', coalesce(v_product.image_url, '')
      ),
      'range_days', v_days,
      'visits', (select visits from event_stats),
      'unique_visitors', (select unique_visitors from event_stats),
      'cart_adds', (select cart_adds from event_stats),
      'unique_cart_adds', (select unique_cart_adds from event_stats),
      'units_sold', (select units_sold from sales),
      'revenue', (select revenue from sales),
      'orders', (select orders from sales)
    )
  );
end;
$$;

revoke all on function public.get_product_seller_analytics(uuid, integer) from public;
revoke all on function public.get_product_seller_analytics(uuid, integer) from anon;
grant execute on function public.get_product_seller_analytics(uuid, integer) to authenticated;

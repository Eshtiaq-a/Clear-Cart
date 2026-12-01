-- Allow sellers to read order lines for their own products (analytics).
-- Buyers keep their existing owner policies; RLS SELECT policies are OR'd.

drop policy if exists order_items_seller_select on public.order_items;
create policy order_items_seller_select
on public.order_items for select
to authenticated
using (
  exists (
    select 1
    from public.products p
    where p.id = order_items.product_id
      and p.seller_id = auth.uid()
  )
);

drop policy if exists orders_seller_select on public.orders;
create policy orders_seller_select
on public.orders for select
to authenticated
using (
  exists (
    select 1
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = orders.id
      and p.seller_id = auth.uid()
  )
);

-- Aggregated seller sales helper (no buyer identity in the payload).
create or replace function public.get_seller_sales_analytics(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  v_start date := (timezone('utc', now())::date - (v_days - 1));
begin
  if v_user_id is null then
    raise exception 'Unauthorized'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = v_user_id
      and is_seller = true
  ) then
    raise exception 'Seller access required'
      using errcode = '42501';
  end if;

  return (
    with seller_lines as (
      select
        oi.id as line_id,
        oi.order_id,
        oi.product_id,
        coalesce(p.name, 'Product') as product_name,
        coalesce(nullif(trim(p.category), ''), 'Uncategorized') as category,
        coalesce(oi.quantity, 0)::numeric as quantity,
        (coalesce(oi.price, 0) * coalesce(oi.quantity, 0))::numeric as revenue,
        timezone('utc', o.created_at)::date as sale_date
      from public.order_items oi
      join public.products p on p.id = oi.product_id
      join public.orders o on o.id = oi.order_id
      where p.seller_id = v_user_id
        and timezone('utc', o.created_at)::date >= v_start
    ),
    day_series as (
      select generate_series(v_start, timezone('utc', now())::date, '1 day'::interval)::date as sale_date
    ),
    totals as (
      select
        coalesce(sum(revenue), 0)::numeric as revenue,
        coalesce(sum(quantity), 0)::numeric as units,
        count(distinct order_id)::integer as orders
      from seller_lines
    ),
    series as (
      select
        d.sale_date::text as date,
        coalesce(sum(sl.revenue), 0)::numeric as revenue,
        coalesce(sum(sl.quantity), 0)::numeric as units,
        count(distinct sl.order_id)::integer as orders
      from day_series d
      left join seller_lines sl on sl.sale_date = d.sale_date
      group by d.sale_date
      order by d.sale_date
    ),
    top_products as (
      select
        product_id::text as product_id,
        product_name as name,
        sum(revenue)::numeric as revenue,
        sum(quantity)::numeric as units
      from seller_lines
      group by product_id, product_name
      order by sum(revenue) desc, sum(quantity) desc
      limit 5
    ),
    by_category as (
      select
        category,
        sum(revenue)::numeric as revenue,
        sum(quantity)::numeric as units
      from seller_lines
      group by category
      order by sum(revenue) desc
      limit 6
    )
    select jsonb_build_object(
      'range_days', v_days,
      'totals', jsonb_build_object(
        'revenue', (select revenue from totals),
        'units', (select units from totals),
        'orders', (select orders from totals),
        'avg_order_value', case
          when (select orders from totals) > 0
            then round((select revenue from totals) / (select orders from totals), 2)
          else 0
        end
      ),
      'series', coalesce((select jsonb_agg(jsonb_build_object(
        'date', date,
        'revenue', revenue,
        'units', units,
        'orders', orders
      ) order by date) from series), '[]'::jsonb),
      'top_products', coalesce((select jsonb_agg(jsonb_build_object(
        'product_id', product_id,
        'name', name,
        'revenue', revenue,
        'units', units
      )) from top_products), '[]'::jsonb),
      'by_category', coalesce((select jsonb_agg(jsonb_build_object(
        'category', category,
        'revenue', revenue,
        'units', units
      )) from by_category), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.get_seller_sales_analytics(integer) from public;
revoke all on function public.get_seller_sales_analytics(integer) from anon;
grant execute on function public.get_seller_sales_analytics(integer) to authenticated;

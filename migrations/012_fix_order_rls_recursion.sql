-- Fix infinite RLS recursion between orders <-> order_items policies.
-- Seller SELECT policies introduced in 006_seller_analytics.sql query the
-- sibling table, which re-enters the other policy and recurses (42P17).
-- Customer order pages fail; admin still works via service-role bypass.
--
-- Approach: evaluate ownership / seller membership through SECURITY DEFINER
-- helpers that read base tables without re-applying RLS.

create or replace function public.order_owned_by_auth_user(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.orders o
    where o.id = p_order_id
      and o.user_id = auth.uid()
  );
$$;

create or replace function public.order_sold_by_auth_seller(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = p_order_id
      and p.seller_id = auth.uid()
  );
$$;

create or replace function public.order_item_sold_by_auth_seller(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.products p
    where p.id = p_product_id
      and p.seller_id = auth.uid()
  );
$$;

revoke all on function public.order_owned_by_auth_user(uuid) from public;
revoke all on function public.order_sold_by_auth_seller(uuid) from public;
revoke all on function public.order_item_sold_by_auth_seller(uuid) from public;
grant execute on function public.order_owned_by_auth_user(uuid) to authenticated;
grant execute on function public.order_sold_by_auth_seller(uuid) to authenticated;
grant execute on function public.order_item_sold_by_auth_seller(uuid) to authenticated;

drop policy if exists orders_owner_select on public.orders;
create policy orders_owner_select
on public.orders for select
to authenticated
using (user_id = auth.uid());

drop policy if exists orders_seller_select on public.orders;
create policy orders_seller_select
on public.orders for select
to authenticated
using (public.order_sold_by_auth_seller(id));

drop policy if exists order_items_owner_select on public.order_items;
create policy order_items_owner_select
on public.order_items for select
to authenticated
using (public.order_owned_by_auth_user(order_id));

drop policy if exists order_items_seller_select on public.order_items;
create policy order_items_seller_select
on public.order_items for select
to authenticated
using (public.order_item_sold_by_auth_seller(product_id));

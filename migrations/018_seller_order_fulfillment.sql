-- Migration 018: Full Seller Order Dispatch, Delivery & Cancellation with Safe Stock Restoration
-- Apply after migrations/017_gamification_leaderboard_and_ngo_rescue.sql.
--
-- Enables approved sellers who own items in an order to confirm, deliver, or cancel
-- orders directly from Seller Hub without requiring admin intervention or service-role
-- bypass, while safely restoring stock for still-sellable listings on cancellation.

create or replace function public.seller_set_order_status(
  p_order_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_old_status text;
  v_item record;
begin
  if v_uid is null then
    raise exception 'Unauthorized'
      using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_uid;

  if coalesce(v_role, '') not in ('seller', 'admin', 'super_admin')
     or not public.seller_is_active(v_uid) then
    raise exception 'Approved active seller account required'
      using errcode = '42501';
  end if;

  if p_status not in ('confirmed', 'delivered', 'cancelled') then
    raise exception 'Invalid order status: %', coalesce(p_status, 'null')
      using errcode = '22023';
  end if;

  if not public.order_sold_by_auth_seller(p_order_id)
     and coalesce(v_role, '') not in ('admin', 'super_admin') then
    raise exception 'Order not found for this seller'
      using errcode = '42501';
  end if;

  select status into v_old_status
  from public.orders
  where id = p_order_id
  for update;

  if v_old_status is null then
    raise exception 'Order not found'
      using errcode = 'P0002';
  end if;

  if v_old_status = p_status then
    return jsonb_build_object('id', p_order_id, 'status', p_status);
  end if;

  if not (
    (v_old_status = 'pending' and p_status in ('confirmed', 'delivered', 'cancelled'))
    or (v_old_status = 'confirmed' and p_status in ('delivered', 'cancelled'))
  ) then
    raise exception 'Cannot move order from % to %', v_old_status, p_status
      using errcode = '22023';
  end if;

  -- Restore stock for non-deleted, still-sellable products when cancelling an active order
  if p_status = 'cancelled' and v_old_status in ('pending', 'confirmed') then
    for v_item in
      select oi.product_id, sum(oi.quantity) as qty
      from public.order_items oi
      where oi.order_id = p_order_id
      group by oi.product_id
    loop
      update public.products p
      set stock = coalesce(p.stock, 0) + v_item.qty
      where p.id = v_item.product_id
        and p.deleted_at is null
        and public.listing_is_sellable(
          p.category,
          p.expiry_date,
          p.date_type,
          p.name,
          p.description,
          coalesce(p.category_override_confirmed, false)
        );
    end loop;
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id;

  return jsonb_build_object(
    'id', p_order_id,
    'previous_status', v_old_status,
    'status', p_status
  );
end;
$$;

revoke all on function public.seller_set_order_status(uuid, text) from public;
grant execute on function public.seller_set_order_status(uuid, text) to authenticated;

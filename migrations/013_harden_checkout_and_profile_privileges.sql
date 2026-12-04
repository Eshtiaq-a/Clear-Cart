-- MVP audit: block checkout of soft-deleted products; protect sensitive profile columns.

-- 1) Extend privilege protection beyond is_admin / is_seller.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.is_seller is distinct from old.is_seller
      or new.is_admin is distinct from old.is_admin
      or new.admin_role is distinct from old.admin_role
      or new.account_status is distinct from old.account_status
      or new.flagged is distinct from old.flagged
      or new.admin_notes is distinct from old.admin_notes
      or new.flag_reason is distinct from old.flag_reason
      or new.status_updated_at is distinct from old.status_updated_at
      or new.status_updated_by is distinct from old.status_updated_by then
      if auth.role() = 'service_role' then
        return new;
      end if;
      if current_setting('app.allow_privilege_change', true) = 'on' then
        return new;
      end if;
      raise exception 'Privilege columns are protected'
        using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' then
    if coalesce(new.is_seller, false) = true
      or coalesce(new.is_admin, false) = true
      or new.admin_role is not null
      or coalesce(new.account_status, 'active') <> 'active'
      or coalesce(new.flagged, false) = true then
      if auth.role() = 'service_role' then
        return new;
      end if;
      if current_setting('app.allow_privilege_change', true) = 'on' then
        return new;
      end if;
      -- Force safe defaults for client inserts.
      new.is_seller := false;
      new.is_admin := false;
      new.admin_role := null;
      new.account_status := 'active';
      new.flagged := false;
      new.admin_notes := null;
      new.flag_reason := null;
      new.status_updated_at := null;
      new.status_updated_by := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_privileges on public.profiles;
create trigger profiles_protect_privileges
before insert or update on public.profiles
for each row
execute function public.protect_profile_privileges();

-- 2) Reject soft-deleted / missing products during COD checkout (atomic stock lock).
create or replace function public.place_cod_order()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_total numeric := 0;
  v_cart record;
  v_product record;
  -- Must match DELIVERY_LEAD_DAYS in src/lib/expiry.ts
  v_delivery_lead_days integer := 2;
  v_min_safe_expiry date := (current_date + v_delivery_lead_days);
begin
  if v_user_id is null then
    raise exception 'Unauthorized'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.cart_items
    where user_id = v_user_id
  ) then
    raise exception 'Your cart is empty';
  end if;

  for v_cart in
    select
      ci.product_id,
      sum(ci.quantity)::integer as quantity
    from public.cart_items ci
    where ci.user_id = v_user_id
    group by ci.product_id
  loop
    select
      p.id,
      p.name,
      p.discounted_price,
      p.original_price,
      p.stock,
      p.expiry_date,
      p.deleted_at
    into v_product
    from public.products p
    where p.id = v_cart.product_id
    for update;

    if v_product.id is null or v_product.deleted_at is not null then
      raise exception 'A product in your cart is no longer available';
    end if;

    if v_cart.quantity > coalesce(v_product.stock, 0) then
      raise exception '% has only % left in stock',
        v_product.name,
        coalesce(v_product.stock, 0);
    end if;

    if v_product.expiry_date is not null
       and v_product.expiry_date < v_min_safe_expiry then
      raise exception
        '% expires before estimated delivery and cannot be ordered',
        coalesce(v_product.name, 'A product');
    end if;

    v_total := v_total
      + (coalesce(v_product.discounted_price, 0) * v_cart.quantity);
  end loop;

  insert into public.orders (user_id, total, status)
  values (v_user_id, v_total, 'pending')
  returning id into v_order_id;

  for v_cart in
    select
      ci.product_id,
      sum(ci.quantity)::integer as quantity
    from public.cart_items ci
    where ci.user_id = v_user_id
    group by ci.product_id
  loop
    select
      p.discounted_price,
      p.original_price,
      p.stock,
      p.deleted_at
    into v_product
    from public.products p
    where p.id = v_cart.product_id
    for update;

    if v_product.deleted_at is not null then
      raise exception 'A product in your cart is no longer available';
    end if;

    insert into public.order_items (
      order_id,
      product_id,
      quantity,
      price,
      original_price
    )
    values (
      v_order_id,
      v_cart.product_id,
      v_cart.quantity,
      coalesce(v_product.discounted_price, 0),
      coalesce(v_product.original_price, v_product.discounted_price, 0)
    );

    update public.products
    set stock = v_product.stock - v_cart.quantity
    where id = v_cart.product_id;
  end loop;

  delete from public.cart_items
  where user_id = v_user_id;

  return v_order_id;
end;
$$;

revoke execute on function public.place_cod_order() from public;
revoke execute on function public.place_cod_order() from anon;
grant execute on function public.place_cod_order() to authenticated;

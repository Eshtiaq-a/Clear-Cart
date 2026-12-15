-- Sellability, checkout integrity, and seller visibility.
-- Apply after migrations/013_harden_checkout_and_profile_privileges.sql.
--
-- Policy (must match src/lib/expiry-transparency.ts):
-- Dates use the Asia/Dhaka calendar.
-- use_by or unspecified dates on a dated/food listing are sellable only when
-- expiry_date >= Dhaka today + 2 (cash-on-delivery lead).
-- best_before is sellable on the labelled day and after, until the date is past
-- (expiry_date >= Dhaka today). Past best-before is not sold: Food Safety Act
-- 2013 s.29, and Bangladesh date labels are often ambiguous.
-- Known non-perishable categories ignore dates unless the name looks like food
-- and the seller has not confirmed that category.
-- A food listing cannot have its expiry cleared while it still has stock.

alter table public.products
  add column if not exists category_override_confirmed boolean not null default false;

alter table public.orders
  add column if not exists idempotency_key text,
  add column if not exists delivery_name text,
  add column if not exists delivery_phone text,
  add column if not exists delivery_address text;

create unique index if not exists orders_user_idempotency_key_idx
  on public.orders (user_id, idempotency_key)
  where idempotency_key is not null;

-- Kilogram lines need fractional quantities. Piece lines stay whole numbers in the app.
alter table public.cart_items
  alter column quantity type numeric(12, 2) using quantity::numeric;

alter table public.order_items
  alter column quantity type numeric(12, 2) using quantity::numeric;

-- Collapse duplicate cart lines before the unique constraint.
with ranked as (
  select
    id,
    user_id,
    product_id,
    quantity,
    sum(quantity) over (partition by user_id, product_id) as total_quantity,
    row_number() over (partition by user_id, product_id order by id) as rn
  from public.cart_items
)
update public.cart_items as cart
set quantity = ranked.total_quantity
from ranked
where cart.id = ranked.id
  and ranked.rn = 1
  and ranked.total_quantity is distinct from cart.quantity;

delete from public.cart_items
where id in (
  select id
  from (
    select id, row_number() over (partition by user_id, product_id order by id) as rn
    from public.cart_items
  ) duplicates
  where rn > 1
);

create unique index if not exists cart_items_user_product_idx
  on public.cart_items (user_id, product_id);

-- Placeholder best-before dates on non-food seed rows were driving expiry discounts.
update public.products
set expiry_date = null,
    date_type = null
where category in (
  'Electronics',
  'Smartphones',
  'Laptops & Computers',
  'Accessories',
  'Fashion & Clothing',
  'Shoes',
  'Home & Living',
  'Gaming',
  'Sports & Fitness',
  'Books & Stationery',
  'Furniture',
  'Travel & Lifestyle',
  'Kitchen & Appliances'
)
and expiry_date is not null
and coalesce(category_override_confirmed, false) = false;

create or replace function public.listing_is_sellable(
  p_category text,
  p_expiry date,
  p_date_type text,
  p_name text,
  p_description text default '',
  p_category_change_confirmed boolean default false
) returns boolean
language plpgsql
stable
as $$
declare
  v_today date := (timezone('Asia/Dhaka', now()))::date;
  v_text text := lower(coalesce(p_name, '') || ' ' || coalesce(p_description, ''));
  v_perishable boolean;
  v_food boolean;
  v_apply boolean;
begin
  v_perishable := coalesce(p_category, '') in (
    'Groceries & Food',
    'Beauty & Personal Care',
    'Baby & Kids'
  );
  v_food := v_text ~ '(^|[^[:alnum:]])(yogurt|yoghurt|milk|dudh|doodh|rice|chal|chaal|egg|eggs|dim|deem|atta|aata|flour|onion|peyaj|piaj|pyaj|chicken|murgi|murgir|fish|ilish|biscuit|biscut|cookie|cookies|juice|bread|dal|mango|banana|nido|roshogolla|besan|chinigura|miniket|morich|lebu)([^[:alnum:]]|$)';
  if v_text ~ '(serum|lipstick|shampoo|lotion|sunscreen|cleanser)'
     and v_text !~ '(milk|rice|chal|egg|dim|atta|chicken|murgi|biscuit|juice|bread|yogurt|dudh)' then
    v_food := false;
  end if;
  if v_food and not v_perishable and coalesce(p_category_change_confirmed, false) then
    v_food := false;
  end if;

  v_apply := v_perishable or v_food or (coalesce(btrim(p_category), '') = '' and p_expiry is not null);
  if not v_apply then
    return true;
  end if;
  if p_expiry is null then
    return false;
  end if;
  if p_date_type = 'best_before' then
    return p_expiry >= v_today;
  end if;
  return p_expiry >= (v_today + 2);
end;
$$;

create or replace function public.enforce_product_sellability()
returns trigger
language plpgsql
as $$
declare
  v_food_category boolean;
begin
  if new.deleted_at is not null or coalesce(new.stock, 0) <= 0 then
    return new;
  end if;

  v_food_category := coalesce(new.category, '') in (
    'Groceries & Food',
    'Beauty & Personal Care',
    'Baby & Kids'
  );

  if tg_op = 'UPDATE'
     and old.expiry_date is not null
     and new.expiry_date is null
     and v_food_category then
    raise exception 'Food listings cannot have their expiry date cleared'
      using errcode = '23514';
  end if;

  if not public.listing_is_sellable(
    new.category,
    new.expiry_date,
    new.date_type,
    new.name,
    new.description,
    coalesce(new.category_override_confirmed, false)
  ) then
    raise exception 'This listing is not sellable under Clear Cart expiry rules'
      using errcode = '23514';
  end if;

  if tg_op = 'INSERT'
     or (tg_op = 'UPDATE' and new.discounted_price is distinct from old.discounted_price) then
    if coalesce(new.discounted_price, 0) <= 0 then
      raise exception 'Selling price must be greater than 0'
        using errcode = '23514';
    end if;
  end if;

  if coalesce(new.stock_unit, 'piece') = 'piece'
     and new.stock <> trunc(new.stock)
     and (
       tg_op = 'INSERT'
       or (tg_op = 'UPDATE' and new.stock is distinct from old.stock)
     ) then
    raise exception 'Piece stock must be a whole number'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists products_enforce_sellability on public.products;
create trigger products_enforce_sellability
before insert or update on public.products
for each row
execute function public.enforce_product_sellability();

create or replace function public.seller_is_active(p_seller_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_seller_id is null
    or exists (
      select 1
      from public.profiles
      where id = p_seller_id
        and account_status = 'active'
    );
$$;

revoke all on function public.seller_is_active(uuid) from public;
grant execute on function public.seller_is_active(uuid) to anon, authenticated;

drop policy if exists products_public_read on public.products;
create policy products_public_read
on public.products for select
to anon, authenticated
using (
  (
    deleted_at is null
    and public.seller_is_active(seller_id)
  )
  or seller_id = auth.uid()
  or exists (
    select 1
    from public.profiles as viewer
    where viewer.id = auth.uid()
      and viewer.is_admin = true
  )
);

-- Checkout: lock the cart, require delivery details, ignore duplicate keys,
-- and apply the same sellability rule as the app.
drop function if exists public.place_cod_order();

create function public.place_cod_order(
  p_idempotency_key text default null,
  p_delivery_name text default null,
  p_delivery_phone text default null,
  p_delivery_address text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_existing uuid;
  v_total numeric := 0;
  v_cart record;
  v_product record;
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_name text := btrim(coalesce(p_delivery_name, ''));
  v_phone text := regexp_replace(coalesce(p_delivery_phone, ''), '[[:space:]-]', '', 'g');
  v_address text := btrim(coalesce(p_delivery_address, ''));
begin
  if v_user_id is null then
    raise exception 'Unauthorized'
      using errcode = '42501';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Enter the name of the person receiving the order';
  end if;
  if v_phone !~ '^(\+880|880|0)1[3-9][0-9]{8}$' then
    raise exception 'Enter a valid Bangladesh mobile number';
  end if;
  if char_length(v_address) < 8 or char_length(v_address) > 400 then
    raise exception 'Enter a delivery address';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  if v_key is not null then
    select id into v_existing
    from public.orders
    where user_id = v_user_id
      and idempotency_key = v_key;
    if v_existing is not null then
      return v_existing;
    end if;
  end if;

  perform 1
  from public.cart_items
  where user_id = v_user_id
  for update;

  if not exists (
    select 1 from public.cart_items where user_id = v_user_id
  ) then
    raise exception 'Your cart is empty';
  end if;

  for v_cart in
    select ci.product_id, sum(ci.quantity) as quantity
    from public.cart_items ci
    where ci.user_id = v_user_id
    group by ci.product_id
  loop
    select
      p.id,
      p.name,
      p.description,
      p.category,
      p.discounted_price,
      p.original_price,
      p.stock,
      p.expiry_date,
      p.date_type,
      p.deleted_at,
      p.seller_id,
      p.category_override_confirmed
    into v_product
    from public.products p
    where p.id = v_cart.product_id
    for update;

    if v_product.id is null or v_product.deleted_at is not null then
      raise exception 'A product in your cart is no longer available';
    end if;

    if v_product.seller_id is not null and not public.seller_is_active(v_product.seller_id) then
      raise exception '% is not available for purchase', coalesce(v_product.name, 'A product');
    end if;

    if coalesce(v_product.discounted_price, 0) <= 0 then
      raise exception '% is not available for purchase', coalesce(v_product.name, 'A product');
    end if;

    if v_cart.quantity > coalesce(v_product.stock, 0) then
      raise exception '% has only % left in stock',
        v_product.name,
        coalesce(v_product.stock, 0);
    end if;

    if not public.listing_is_sellable(
      v_product.category,
      v_product.expiry_date,
      v_product.date_type,
      v_product.name,
      v_product.description,
      coalesce(v_product.category_override_confirmed, false)
    ) then
      raise exception '% is not eligible for sale', coalesce(v_product.name, 'A product');
    end if;

    v_total := v_total + (coalesce(v_product.discounted_price, 0) * v_cart.quantity);
  end loop;

  insert into public.orders (
    user_id,
    total,
    status,
    idempotency_key,
    delivery_name,
    delivery_phone,
    delivery_address
  )
  values (v_user_id, v_total, 'pending', v_key, v_name, v_phone, v_address)
  returning id into v_order_id;

  for v_cart in
    select ci.product_id, sum(ci.quantity) as quantity
    from public.cart_items ci
    where ci.user_id = v_user_id
    group by ci.product_id
  loop
    select p.discounted_price, p.original_price, p.stock, p.deleted_at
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
exception
  when unique_violation then
    select id into v_existing
    from public.orders
    where user_id = v_user_id
      and idempotency_key = v_key;
    if v_existing is not null then
      return v_existing;
    end if;
    raise;
end;
$$;

revoke all on function public.place_cod_order(text, text, text, text) from public;
revoke all on function public.place_cod_order(text, text, text, text) from anon;
grant execute on function public.place_cod_order(text, text, text, text) to authenticated;

-- Restock when an order is cancelled, and take the stock back if it is reopened.
create or replace function public.admin_set_order_status(
  p_order_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_item record;
  v_product record;
begin
  if v_admin_id is null or public.current_user_admin_role() is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_status not in ('pending', 'confirmed', 'delivered', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if v_order.id is null then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  if v_order.status is distinct from 'cancelled' and p_status = 'cancelled' then
    for v_item in
      select product_id, quantity
      from public.order_items
      where order_id = v_order.id
    loop
      update public.products
      set stock = coalesce(stock, 0) + v_item.quantity
      where id = v_item.product_id;
    end loop;
  elsif v_order.status = 'cancelled' and p_status is distinct from 'cancelled' then
    for v_item in
      select product_id, quantity
      from public.order_items
      where order_id = v_order.id
    loop
      select id, stock, name
      into v_product
      from public.products
      where id = v_item.product_id
      for update;

      if v_product.id is null or coalesce(v_product.stock, 0) < v_item.quantity then
        raise exception 'Not enough stock to reopen this order';
      end if;

      update public.products
      set stock = v_product.stock - v_item.quantity
      where id = v_item.product_id;
    end loop;
  end if;

  update public.orders
  set status = p_status
  where id = v_order.id;

  perform public.write_admin_audit(
    v_admin_id,
    'order_status_' || p_status,
    'order',
    v_order.id::text,
    jsonb_build_object('previous_status', v_order.status, 'next_status', p_status)
  );

  return jsonb_build_object(
    'id', v_order.id,
    'status', p_status,
    'total', v_order.total
  );
end;
$$;

revoke all on function public.admin_set_order_status(uuid, text) from public;
revoke all on function public.admin_set_order_status(uuid, text) from anon;
grant execute on function public.admin_set_order_status(uuid, text) to authenticated;

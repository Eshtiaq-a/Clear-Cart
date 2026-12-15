-- Shopper retention: follows, reviews, and referral codes.
-- Apply after migrations/015_product_event_dedupe.sql.
-- The app hides these sections when this migration has not been applied.

-- Buyers can read their own view events for "recently viewed" and "for you".
drop policy if exists product_events_owner_select on public.product_events;
create policy product_events_owner_select
on public.product_events for select
to authenticated
using (user_id = auth.uid());

create index if not exists product_events_user_view_idx
  on public.product_events (user_id, created_at desc)
  where event_type = 'view' and user_id is not null;

-- Public seller names. Profiles stay private; this view exposes display name only.
create or replace view public.public_sellers as
select
  id,
  coalesce(nullif(btrim(full_name), ''), 'Seller') as display_name
from public.profiles
where is_seller = true
  and account_status = 'active';

revoke all on public.public_sellers from public;
grant select on public.public_sellers to anon, authenticated;

create table if not exists public.seller_follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, seller_id),
  constraint seller_follows_not_self check (follower_id <> seller_id)
);

create index if not exists seller_follows_seller_idx
  on public.seller_follows (seller_id, created_at desc);

alter table public.seller_follows enable row level security;

create or replace function public.profile_is_active_seller(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = p_id
      and is_seller = true
      and account_status = 'active'
  );
$$;

revoke all on function public.profile_is_active_seller(uuid) from public;
grant execute on function public.profile_is_active_seller(uuid) to authenticated;

drop policy if exists seller_follows_select_own on public.seller_follows;
create policy seller_follows_select_own
on public.seller_follows for select
to authenticated
using (follower_id = auth.uid() or seller_id = auth.uid());

drop policy if exists seller_follows_insert_own on public.seller_follows;
create policy seller_follows_insert_own
on public.seller_follows for insert
to authenticated
with check (
  follower_id = auth.uid()
  and follower_id <> seller_id
  and public.profile_is_active_seller(seller_id)
);

drop policy if exists seller_follows_delete_own on public.seller_follows;
create policy seller_follows_delete_own
on public.seller_follows for delete
to authenticated
using (follower_id = auth.uid());

grant select, insert, delete on public.seller_follows to authenticated;

-- Reviews: one per delivered order line, editable only by the author.
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references public.order_items(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  seller_id uuid references public.profiles(id) on delete set null,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_reviews_rating_range check (rating between 1 and 5),
  constraint product_reviews_body_length check (char_length(btrim(body)) between 8 and 800),
  constraint product_reviews_no_markup check (body !~ '[<>]')
);

create index if not exists product_reviews_product_idx
  on public.product_reviews (product_id, created_at desc);
create index if not exists product_reviews_seller_idx
  on public.product_reviews (seller_id, created_at desc);
create index if not exists product_reviews_reviewer_idx
  on public.product_reviews (reviewer_id, created_at desc);

alter table public.product_reviews enable row level security;

create or replace function public.reviewer_can_review_order_item(p_order_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.id = p_order_item_id
      and o.user_id = auth.uid()
      and o.status in ('delivered', 'completed')
  );
$$;

revoke all on function public.reviewer_can_review_order_item(uuid) from public;
grant execute on function public.reviewer_can_review_order_item(uuid) to authenticated;

create or replace function public.protect_review_identity()
returns trigger
language plpgsql
as $$
begin
  if new.reviewer_id is distinct from old.reviewer_id
     or new.order_item_id is distinct from old.order_item_id
     or new.order_id is distinct from old.order_id
     or new.product_id is distinct from old.product_id
     or new.seller_id is distinct from old.seller_id then
    raise exception 'Review identity cannot change';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists product_reviews_protect_identity on public.product_reviews;
create trigger product_reviews_protect_identity
before update on public.product_reviews
for each row execute function public.protect_review_identity();

drop policy if exists product_reviews_public_read on public.product_reviews;
create policy product_reviews_public_read
on public.product_reviews for select
to anon, authenticated
using (true);

drop policy if exists product_reviews_insert_own on public.product_reviews;
create policy product_reviews_insert_own
on public.product_reviews for insert
to authenticated
with check (
  reviewer_id = auth.uid()
  and public.reviewer_can_review_order_item(order_item_id)
  and exists (
    select 1
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.id = product_reviews.order_item_id
      and oi.order_id = product_reviews.order_id
      and oi.product_id = product_reviews.product_id
      and p.seller_id is not distinct from product_reviews.seller_id
  )
);

drop policy if exists product_reviews_update_own on public.product_reviews;
create policy product_reviews_update_own
on public.product_reviews for update
to authenticated
using (reviewer_id = auth.uid())
with check (
  reviewer_id = auth.uid()
  and rating between 1 and 5
  and char_length(btrim(body)) between 8 and 800
  and body !~ '[<>]'
);

drop policy if exists product_reviews_delete_own on public.product_reviews;
create policy product_reviews_delete_own
on public.product_reviews for delete
to authenticated
using (reviewer_id = auth.uid());

grant select on public.product_reviews to anon, authenticated;
grant insert, update, delete on public.product_reviews to authenticated;

-- Referral codes recognize who invited a shopper. No payouts.
alter table public.profiles
  add column if not exists referral_code text;

create or replace function public.generate_referral_code()
returns text
language plpgsql
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
begin
  loop
    candidate := '';
    for i in 1..8 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (
      select 1 from public.profiles where referral_code = candidate
    );
  end loop;
  return candidate;
end;
$$;

create or replace function public.assign_referral_code()
returns trigger
language plpgsql
as $$
begin
  if new.referral_code is null or btrim(new.referral_code) = '' then
    new.referral_code := public.generate_referral_code();
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_assign_referral_code on public.profiles;
create trigger profiles_assign_referral_code
before insert on public.profiles
for each row execute function public.assign_referral_code();

create or replace function public.protect_referral_code()
returns trigger
language plpgsql
as $$
begin
  if old.referral_code is not null and new.referral_code is distinct from old.referral_code then
    new.referral_code := old.referral_code;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_referral_code on public.profiles;
create trigger profiles_protect_referral_code
before update on public.profiles
for each row execute function public.protect_referral_code();

update public.profiles
set referral_code = public.generate_referral_code()
where referral_code is null;

create unique index if not exists profiles_referral_code_idx
  on public.profiles (referral_code);

create table if not exists public.referral_redemptions (
  referred_id uuid primary key references public.profiles(id) on delete cascade,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  created_at timestamptz not null default now(),
  constraint referral_redemptions_not_self check (referred_id <> referrer_id)
);

create index if not exists referral_redemptions_referrer_idx
  on public.referral_redemptions (referrer_id, created_at desc);

alter table public.referral_redemptions enable row level security;

drop policy if exists referral_redemptions_select_involved on public.referral_redemptions;
create policy referral_redemptions_select_involved
on public.referral_redemptions for select
to authenticated
using (referred_id = auth.uid() or referrer_id = auth.uid());

revoke all on public.referral_redemptions from public;
grant select on public.referral_redemptions to authenticated;

create or replace function public.claim_referral(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_referrer uuid;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'signed_out');
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if exists (select 1 from public.referral_redemptions where referred_id = v_user) then
    return jsonb_build_object('ok', true, 'reason', 'already');
  end if;

  select id into v_referrer
  from public.profiles
  where referral_code = v_code;

  if v_referrer is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if v_referrer = v_user then
    return jsonb_build_object('ok', false, 'reason', 'self');
  end if;

  insert into public.referral_redemptions (referred_id, referrer_id, code)
  values (v_user, v_referrer, v_code);

  return jsonb_build_object('ok', true, 'reason', 'recorded');
exception
  when unique_violation then
    return jsonb_build_object('ok', true, 'reason', 'already');
end;
$$;

revoke all on function public.claim_referral(text) from public;
grant execute on function public.claim_referral(text) to authenticated;

-- Admin roles, seller applications, soft-delete products, audit log.
-- Privilege columns (is_admin / is_seller) are protected from client self-promotion.

alter table public.profiles
  add column if not exists is_admin boolean not null default false;

alter table public.products
  add column if not exists deleted_at timestamptz;

create index if not exists products_not_deleted_idx
  on public.products (created_at desc)
  where deleted_at is null;

create table if not exists public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text not null,
  shop_name text not null,
  business_description text not null,
  product_categories text not null,
  products_plan text not null,
  address text not null,
  status text not null default 'pending',
  rejection_reason text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_applications_status_valid
    check (status in ('pending', 'approved', 'rejected')),
  constraint seller_applications_rejection_reason_when_rejected
    check (
      status <> 'rejected'
      or (rejection_reason is not null and length(trim(rejection_reason)) > 0)
    )
);

create unique index if not exists seller_applications_one_pending_per_user
  on public.seller_applications (user_id)
  where status = 'pending';

create index if not exists seller_applications_status_created_idx
  on public.seller_applications (status, created_at desc);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint admin_audit_logs_action_nonempty check (length(trim(action)) > 0),
  constraint admin_audit_logs_target_type_nonempty check (length(trim(target_type)) > 0)
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);

create index if not exists admin_audit_logs_admin_idx
  on public.admin_audit_logs (admin_id, created_at desc);

-- Freeze is_admin / is_seller unless an authorized security-definer path sets a flag.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.is_seller is distinct from old.is_seller
      or new.is_admin is distinct from old.is_admin then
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
      or coalesce(new.is_admin, false) = true then
      if auth.role() = 'service_role' then
        return new;
      end if;
      if current_setting('app.allow_privilege_change', true) = 'on' then
        return new;
      end if;
      -- Force safe defaults for client inserts.
      new.is_seller := false;
      new.is_admin := false;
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

-- Hide soft-deleted products from public catalog reads.
drop policy if exists products_public_read on public.products;
create policy products_public_read
on public.products for select
to anon, authenticated
using (deleted_at is null or seller_id = auth.uid() or exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.is_admin = true
));

-- Sellers may soft-delete (update deleted_at) their own products.
drop policy if exists products_seller_soft_delete on public.products;
-- Covered by existing products_seller_update policy.

alter table public.seller_applications enable row level security;
alter table public.admin_audit_logs enable row level security;

drop policy if exists seller_applications_owner_select on public.seller_applications;
create policy seller_applications_owner_select
on public.seller_applications for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_admin = true
  )
);

drop policy if exists seller_applications_owner_insert on public.seller_applications;
create policy seller_applications_owner_insert
on public.seller_applications for insert
to authenticated
with check (
  user_id = auth.uid()
  and status = 'pending'
);

drop policy if exists seller_applications_admin_update on public.seller_applications;
create policy seller_applications_admin_update
on public.seller_applications for update
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_admin = true
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_admin = true
  )
);

drop policy if exists admin_audit_logs_admin_select on public.admin_audit_logs;
create policy admin_audit_logs_admin_select
on public.admin_audit_logs for select
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_admin = true
  )
);

-- No direct inserts from clients; security definer helpers write audit rows.
revoke insert, update, delete on public.admin_audit_logs from authenticated, anon;
grant select on public.admin_audit_logs to authenticated;
grant select, insert on public.seller_applications to authenticated;
grant update on public.seller_applications to authenticated;

create or replace function public.write_admin_audit(
  p_admin_id uuid,
  p_action text,
  p_target_type text,
  p_target_id text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, metadata)
  values (p_admin_id, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.write_admin_audit(uuid, text, text, text, jsonb) from public;
revoke all on function public.write_admin_audit(uuid, text, text, text, jsonb) from anon, authenticated;

create or replace function public.admin_review_seller_application(
  p_application_id uuid,
  p_decision text,
  p_rejection_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid := auth.uid();
  v_app public.seller_applications%rowtype;
  v_reason text := nullif(trim(coalesce(p_rejection_reason, '')), '');
begin
  if v_admin_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_admin_id and is_admin = true
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  if p_decision = 'rejected' and v_reason is null then
    raise exception 'Rejection reason is required';
  end if;

  select * into v_app
  from public.seller_applications
  where id = p_application_id
  for update;

  if v_app.id is null then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;

  if v_app.status <> 'pending' then
    raise exception 'Only pending applications can be reviewed';
  end if;

  perform set_config('app.allow_privilege_change', 'on', true);

  if p_decision = 'approved' then
    update public.seller_applications
    set
      status = 'approved',
      rejection_reason = null,
      reviewed_by = v_admin_id,
      reviewed_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
    where id = v_app.id;

    insert into public.profiles (id, is_seller, is_admin)
    values (v_app.user_id, true, false)
    on conflict (id) do update
      set is_seller = true;

    perform public.write_admin_audit(
      v_admin_id,
      'seller_application_approved',
      'seller_application',
      v_app.id::text,
      jsonb_build_object('user_id', v_app.user_id, 'shop_name', v_app.shop_name)
    );
  else
    update public.seller_applications
    set
      status = 'rejected',
      rejection_reason = v_reason,
      reviewed_by = v_admin_id,
      reviewed_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
    where id = v_app.id;

    -- Keep applicant as a regular customer.
    update public.profiles
    set is_seller = false
    where id = v_app.user_id;

    perform public.write_admin_audit(
      v_admin_id,
      'seller_application_rejected',
      'seller_application',
      v_app.id::text,
      jsonb_build_object(
        'user_id', v_app.user_id,
        'shop_name', v_app.shop_name,
        'rejection_reason', v_reason
      )
    );
  end if;

  return (
    select jsonb_build_object(
      'id', sa.id,
      'user_id', sa.user_id,
      'status', sa.status,
      'rejection_reason', sa.rejection_reason,
      'reviewed_at', sa.reviewed_at,
      'shop_name', sa.shop_name
    )
    from public.seller_applications sa
    where sa.id = v_app.id
  );
end;
$$;

revoke all on function public.admin_review_seller_application(uuid, text, text) from public;
revoke all on function public.admin_review_seller_application(uuid, text, text) from anon;
grant execute on function public.admin_review_seller_application(uuid, text, text) to authenticated;

-- Soft-delete helper for sellers (preserves order history).
create or replace function public.seller_soft_delete_product(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_product public.products%rowtype;
begin
  if v_user_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_user_id and is_seller = true
  ) then
    raise exception 'Seller access required' using errcode = '42501';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if v_product.id is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  if v_product.seller_id is distinct from v_user_id then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if v_product.deleted_at is not null then
    return jsonb_build_object('id', v_product.id, 'deleted_at', v_product.deleted_at);
  end if;

  update public.products
  set deleted_at = timezone('utc', now())
  where id = v_product.id;

  return jsonb_build_object(
    'id', v_product.id,
    'deleted_at', timezone('utc', now())
  );
end;
$$;

revoke all on function public.seller_soft_delete_product(uuid) from public;
revoke all on function public.seller_soft_delete_product(uuid) from anon;
grant execute on function public.seller_soft_delete_product(uuid) to authenticated;

-- Bootstrap helper: promote an existing auth user by email to admin (service role / SQL editor only).
create or replace function public.bootstrap_admin_by_email(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid;
begin
  if auth.role() is distinct from 'service_role'
    and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Bootstrap requires service role or database owner'
      using errcode = '42501';
  end if;

  select id into v_user_id
  from auth.users
  where lower(email) = lower(trim(p_email))
  limit 1;

  if v_user_id is null then
    raise exception 'No auth user found for email %', p_email;
  end if;

  perform set_config('app.allow_privilege_change', 'on', true);

  insert into public.profiles (id, is_admin, is_seller)
  values (v_user_id, true, false)
  on conflict (id) do update
    set is_admin = true;

  return jsonb_build_object('user_id', v_user_id, 'email', lower(trim(p_email)), 'is_admin', true);
end;
$$;

revoke all on function public.bootstrap_admin_by_email(text) from public;
revoke all on function public.bootstrap_admin_by_email(text) from anon, authenticated;

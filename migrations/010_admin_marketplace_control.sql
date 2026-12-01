-- Expand admin marketplace control: account status, admin roles, notes, order statuses.

alter table public.profiles
  add column if not exists account_status text not null default 'active',
  add column if not exists admin_role text,
  add column if not exists admin_notes text,
  add column if not exists flagged boolean not null default false,
  add column if not exists flag_reason text,
  add column if not exists status_updated_at timestamptz,
  add column if not exists status_updated_by uuid references public.profiles(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_account_status_valid'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_account_status_valid
      check (account_status in ('active', 'suspended', 'banned'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_admin_role_valid'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_admin_role_valid
      check (
        admin_role is null
        or admin_role in ('admin', 'super_admin')
      );
  end if;
end $$;

-- Existing admins become super_admin by default (first operators).
update public.profiles
set admin_role = 'super_admin'
where is_admin = true
  and admin_role is null;

create index if not exists profiles_account_status_idx
  on public.profiles (account_status);

create index if not exists profiles_created_at_idx
  on public.profiles (created_at desc);

-- Expand order statuses used by admin management.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'orders_status_valid'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders drop constraint orders_status_valid;
  end if;
exception when undefined_table then
  null;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_status_valid'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_status_valid
      check (status in ('pending', 'confirmed', 'delivered', 'cancelled'));
  end if;
exception when undefined_table then
  null;
end $$;

create index if not exists orders_status_created_idx
  on public.orders (status, created_at desc);

create or replace function public.current_user_admin_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p.is_admin then coalesce(p.admin_role, 'admin')
    else null
  end
  from public.profiles p
  where p.id = auth.uid();
$$;

revoke all on function public.current_user_admin_role() from public;
grant execute on function public.current_user_admin_role() to authenticated;

create or replace function public.admin_set_account_status(
  p_user_id uuid,
  p_status text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid := auth.uid();
  v_admin_role text;
  v_target public.profiles%rowtype;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if v_admin_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  select case when is_admin then coalesce(admin_role, 'admin') else null end
  into v_admin_role
  from public.profiles
  where id = v_admin_id;

  if v_admin_role is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_status not in ('active', 'suspended', 'banned') then
    raise exception 'Invalid account status';
  end if;

  select * into v_target
  from public.profiles
  where id = p_user_id
  for update;

  if v_target.id is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  if v_target.is_admin and v_admin_role <> 'super_admin' then
    raise exception 'Only super admins can change admin accounts'
      using errcode = '42501';
  end if;

  if v_target.id = v_admin_id and p_status <> 'active' then
    raise exception 'Admins cannot suspend or ban their own account';
  end if;

  -- Keep at least one super admin.
  if v_target.is_admin
    and coalesce(v_target.admin_role, 'admin') = 'super_admin'
    and p_status <> 'active' then
    if (
      select count(*) from public.profiles
      where is_admin = true
        and coalesce(admin_role, 'admin') = 'super_admin'
        and account_status = 'active'
        and id <> v_target.id
    ) = 0 then
      raise exception 'Cannot disable the last active super admin';
    end if;
  end if;

  perform set_config('app.allow_privilege_change', 'on', true);

  update public.profiles
  set
    account_status = p_status,
    status_updated_at = timezone('utc', now()),
    status_updated_by = v_admin_id,
    admin_notes = case
      when v_note is null then admin_notes
      when admin_notes is null or length(trim(admin_notes)) = 0 then v_note
      else admin_notes || E'\n' || to_char(timezone('utc', now()), 'YYYY-MM-DD') || ': ' || v_note
    end,
    -- Suspended/banned sellers lose selling privileges until restored.
    is_seller = case
      when p_status = 'active' then is_seller
      else false
    end
  where id = v_target.id;

  perform public.write_admin_audit(
    v_admin_id,
    'account_status_' || p_status,
    'profile',
    v_target.id::text,
    jsonb_build_object(
      'previous_status', v_target.account_status,
      'next_status', p_status,
      'note', v_note
    )
  );

  return (
    select jsonb_build_object(
      'id', p.id,
      'account_status', p.account_status,
      'is_seller', p.is_seller,
      'is_admin', p.is_admin,
      'admin_role', p.admin_role,
      'admin_notes', p.admin_notes,
      'status_updated_at', p.status_updated_at
    )
    from public.profiles p
    where p.id = v_target.id
  );
end;
$$;

revoke all on function public.admin_set_account_status(uuid, text, text) from public;
revoke all on function public.admin_set_account_status(uuid, text, text) from anon;
grant execute on function public.admin_set_account_status(uuid, text, text) to authenticated;

create or replace function public.admin_update_user_flags(
  p_user_id uuid,
  p_flagged boolean,
  p_flag_reason text default null,
  p_admin_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid := auth.uid();
begin
  if v_admin_id is null or public.current_user_admin_role() is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  update public.profiles
  set
    flagged = coalesce(p_flagged, flagged),
    flag_reason = case
      when p_flagged is true then nullif(trim(coalesce(p_flag_reason, '')), '')
      when p_flagged is false then null
      else flag_reason
    end,
    admin_notes = coalesce(nullif(trim(coalesce(p_admin_notes, '')), ''), admin_notes)
  where id = p_user_id;

  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  perform public.write_admin_audit(
    v_admin_id,
    case when p_flagged then 'account_flagged' else 'account_unflagged' end,
    'profile',
    p_user_id::text,
    jsonb_build_object('flag_reason', p_flag_reason)
  );

  return (
    select jsonb_build_object(
      'id', id,
      'flagged', flagged,
      'flag_reason', flag_reason,
      'admin_notes', admin_notes
    )
    from public.profiles
    where id = p_user_id
  );
end;
$$;

revoke all on function public.admin_update_user_flags(uuid, boolean, text, text) from public;
revoke all on function public.admin_update_user_flags(uuid, boolean, text, text) from anon;
grant execute on function public.admin_update_user_flags(uuid, boolean, text, text) to authenticated;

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

-- Promote bootstrap admins to super_admin and keep bootstrap in sync.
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

  insert into public.profiles (id, is_admin, is_seller, admin_role, account_status)
  values (v_user_id, true, false, 'super_admin', 'active')
  on conflict (id) do update
    set is_admin = true,
        admin_role = 'super_admin',
        account_status = 'active';

  return jsonb_build_object(
    'user_id', v_user_id,
    'email', lower(trim(p_email)),
    'is_admin', true,
    'admin_role', 'super_admin'
  );
end;
$$;

revoke all on function public.bootstrap_admin_by_email(text) from public;
revoke all on function public.bootstrap_admin_by_email(text) from anon, authenticated;

-- Only super admins can grant or revoke admin access.
create or replace function public.admin_set_admin_role(
  p_user_id uuid,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid := auth.uid();
  v_admin_role text;
  v_target public.profiles%rowtype;
begin
  if v_admin_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  select case when is_admin then coalesce(admin_role, 'admin') else null end
  into v_admin_role
  from public.profiles
  where id = v_admin_id;

  if v_admin_role is distinct from 'super_admin' then
    raise exception 'Only super admins can create or promote other admins'
      using errcode = '42501';
  end if;

  if p_role not in ('none', 'admin', 'super_admin') then
    raise exception 'Invalid admin role';
  end if;

  select * into v_target
  from public.profiles
  where id = p_user_id
  for update;

  if v_target.id is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  if v_target.id = v_admin_id and p_role = 'none' then
    raise exception 'Super admins cannot revoke their own admin access';
  end if;

  if coalesce(v_target.admin_role, 'admin') = 'super_admin'
    and v_target.is_admin
    and p_role <> 'super_admin' then
    if (
      select count(*) from public.profiles
      where is_admin = true
        and coalesce(admin_role, 'admin') = 'super_admin'
        and account_status = 'active'
        and id <> v_target.id
    ) = 0 then
      raise exception 'Cannot demote the last active super admin';
    end if;
  end if;

  perform set_config('app.allow_privilege_change', 'on', true);

  update public.profiles
  set
    is_admin = (p_role <> 'none'),
    admin_role = case when p_role = 'none' then null else p_role end
  where id = v_target.id;

  perform public.write_admin_audit(
    v_admin_id,
    case
      when p_role = 'none' then 'admin_revoked'
      when p_role = 'super_admin' then 'admin_promoted_super'
      else 'admin_promoted'
    end,
    'profile',
    v_target.id::text,
    jsonb_build_object(
      'previous_role', case when v_target.is_admin then coalesce(v_target.admin_role, 'admin') else 'none' end,
      'next_role', p_role
    )
  );

  return (
    select jsonb_build_object(
      'id', id,
      'is_admin', is_admin,
      'admin_role', admin_role
    )
    from public.profiles
    where id = v_target.id
  );
end;
$$;

revoke all on function public.admin_set_admin_role(uuid, text) from public;
revoke all on function public.admin_set_admin_role(uuid, text) from anon;
grant execute on function public.admin_set_admin_role(uuid, text) to authenticated;

-- Admin product moderation: archive and restore listings.
create or replace function public.admin_set_product_deleted(
  p_product_id uuid,
  p_deleted boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid := auth.uid();
  v_product public.products%rowtype;
  v_deleted_at timestamptz;
begin
  if v_admin_id is null or public.current_user_admin_role() is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if v_product.id is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  v_deleted_at := case when p_deleted then timezone('utc', now()) else null end;

  update public.products
  set deleted_at = v_deleted_at
  where id = v_product.id;

  perform public.write_admin_audit(
    v_admin_id,
    case when p_deleted then 'product_archived' else 'product_restored' end,
    'product',
    v_product.id::text,
    jsonb_build_object(
      'name', v_product.name,
      'seller_id', v_product.seller_id,
      'deleted', p_deleted
    )
  );

  return jsonb_build_object(
    'id', v_product.id,
    'deleted_at', v_deleted_at,
    'name', v_product.name
  );
end;
$$;

revoke all on function public.admin_set_product_deleted(uuid, boolean) from public;
revoke all on function public.admin_set_product_deleted(uuid, boolean) from anon;
grant execute on function public.admin_set_product_deleted(uuid, boolean) to authenticated;

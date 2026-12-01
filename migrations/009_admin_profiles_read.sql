-- Allow admins to read all profiles (needed for /admin/users and overview counts).
-- Previously only profiles_owner_read existed (id = auth.uid()), so admins only saw themselves.
--
-- IMPORTANT: use a SECURITY DEFINER helper for the admin check to avoid recursive RLS
-- when a profiles policy queries profiles again.

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

revoke all on function public.current_user_is_admin() from public;
grant execute on function public.current_user_is_admin() to authenticated;

drop policy if exists profiles_admin_select on public.profiles;
create policy profiles_admin_select
on public.profiles for select
to authenticated
using (public.current_user_is_admin());

-- Backfill profile rows for auth users that never got one (common for older accounts).
insert into public.profiles (id, full_name, is_seller, is_admin)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(u.email, 'user'), '@', 1)
  ),
  false,
  false
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

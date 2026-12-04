# Migration 013 checklist

Apply `013_harden_checkout_and_profile_privileges.sql` in the Supabase SQL editor (or CLI) after 012.

## Verify

1. Soft-deleted product in cart → `place_cod_order()` raises “no longer available”; stock unchanged.
2. Active product with stock → order succeeds; stock decrements; cart clears.
3. Authenticated user `update profiles set account_status = 'active' where id = auth.uid()` while banned → fails with privilege protected.
4. Authenticated user `update profiles set admin_role = 'super_admin'` → fails unless `app.allow_privilege_change` / service role / admin RPC.
5. Admin RPCs that set `app.allow_privilege_change` still work (`admin_set_account_status`, `admin_set_admin_role`).

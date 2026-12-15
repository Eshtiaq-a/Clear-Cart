-- Stop anonymous clients from inflating product_events.
-- Apply after migrations/014_sellability_checkout_integrity.sql.
-- Direct inserts are revoked. record_product_event ignores a repeat of the
-- same visitor, product, and event type inside 30 minutes.

create or replace function public.record_product_event(
  p_product_id uuid,
  p_event_type text,
  p_visitor_key text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_key text := left(btrim(coalesce(p_visitor_key, '')), 120);
  v_existing uuid;
begin
  if p_event_type not in ('view', 'cart_add') then
    raise exception 'Invalid event type';
  end if;
  if v_key = '' then
    raise exception 'visitor_key is required';
  end if;
  if not exists (
    select 1
    from public.products
    where id = p_product_id
      and deleted_at is null
  ) then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  select id into v_existing
  from public.product_events
  where product_id = p_product_id
    and event_type = p_event_type
    and visitor_key = v_key
    and created_at > now() - interval '30 minutes'
  order by created_at desc
  limit 1;

  if v_existing is not null then
    return jsonb_build_object('ok', true, 'deduped', true, 'id', v_existing);
  end if;

  insert into public.product_events (product_id, event_type, visitor_key, user_id)
  values (p_product_id, p_event_type, v_key, v_user_id)
  returning id into v_existing;

  return jsonb_build_object('ok', true, 'deduped', false, 'id', v_existing);
end;
$$;

revoke all on function public.record_product_event(uuid, text, text) from public;
grant execute on function public.record_product_event(uuid, text, text) to anon, authenticated;

drop policy if exists product_events_insert_public on public.product_events;

revoke insert on public.product_events from anon;
revoke insert on public.product_events from authenticated;

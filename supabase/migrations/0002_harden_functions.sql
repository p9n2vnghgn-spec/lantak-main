-- Security advisor fixes: fixed search_path, and trigger-only functions are not callable over /rest/v1/rpc.
-- Triggers still fire: they run as the table owner, not through EXECUTE grants.
alter function public.set_order_code() set search_path = public;
revoke execute on function public.handle_new_user(), public.on_order_status(), public.on_purchase_insert(), public.on_shipment_cost(), public.set_order_code() from public, anon, authenticated;
-- is_admin() is evaluated inside RLS policies for signed-in users, so only they keep it.
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

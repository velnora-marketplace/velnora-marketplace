-- VELNORA: server-side payment progression guard
-- Applied to the production Supabase database on 2026-12-08.
-- Prevents direct REST/API status updates from moving unpaid wallet transfers
-- into processing, shipped, or delivered. The admin confirmation RPC must set
-- payment_status='paid' after independently verifying receipt and settlement.

create or replace function public.guard_wallet_order_progression()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status is distinct from old.status
     and new.status in ('processing', 'shipped', 'delivered')
     and new.payment_method = 'wallet_transfer'
     and new.payment_status <> 'paid' then
    raise exception 'لا يمكن تجهيز أو شحن أو تسليم طلب المحفظة قبل تأكيد الإدارة استلام المبلغ.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_guard_wallet_order_progression on public.orders;

create trigger trg_guard_wallet_order_progression
before update of status on public.orders
for each row
execute function public.guard_wallet_order_progression();

-- Trigger functions are invoked by their installed triggers, not as public RPCs.
-- Remove direct API execution rights while preserving trigger behavior.
revoke execute on function public.restore_order_resources_on_cancel()
  from public, anon, authenticated;

revoke execute on function public.guard_wallet_order_progression()
  from public, anon, authenticated;


-- Fail-closed administrator authorization for payment confirmation.
-- current_user_role() returns NULL when an authenticated user has no profile row.
-- Using <> 'admin' would evaluate to NULL and PL/pgSQL IF would not reject it.
-- IS DISTINCT FROM rejects both non-admin and NULL roles.
create or replace function public.admin_confirm_order_payment(p_order_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'admin' then
    raise exception 'غير مصرح: تأكيد الدفع متاح للإدارة فقط.';
  end if;

  select * into v_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'الطلب غير موجود.'; end if;
  if v_order.payment_method <> 'wallet_transfer' then
    raise exception 'طريقة دفع الطلب ليست أورنج كاش.';
  end if;
  if v_order.payment_status='paid' then
    return jsonb_build_object('id',v_order.id,'payment_status','paid');
  end if;
  if v_order.payment_status not in ('awaiting_confirmation','transfer_reported') then
    raise exception 'حالة الدفع الحالية لا تسمح بالتأكيد.';
  end if;
  update public.orders set payment_status='paid' where id=p_order_id;
  return jsonb_build_object('id',p_order_id,'payment_status','paid');
end;
$function$;

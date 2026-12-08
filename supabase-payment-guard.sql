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

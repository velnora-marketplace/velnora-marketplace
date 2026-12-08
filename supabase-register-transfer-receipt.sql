-- Private transfer receipt registration for authenticated customer orders.
-- Run after supabase-private-transfer-receipts.sql.
alter table public.orders
  add column if not exists transfer_receipt_path text,
  add column if not exists transfer_receipt_uploaded_at timestamptz;

create or replace function public.register_transfer_receipt(
  p_order_id bigint,
  p_object_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'سجّل الدخول إلى حسابك لرفع إيصال التحويل.';
  end if;

  if p_order_id is null or p_order_id < 1
     or p_object_path is null
     or length(p_object_path) > 500
     or p_object_path !~* ('^' || v_uid::text || '/' || p_order_id::text || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$') then
    raise exception 'مسار ملف الإيصال غير صالح.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'الطلب غير موجود في حسابك.';
  end if;
  if v_order.payment_method <> 'wallet_transfer' then
    raise exception 'رفع الإيصال متاح لطلبات المحفظة الإلكترونية فقط.';
  end if;
  if v_order.status <> 'awaiting_transfer_review'
     or v_order.payment_status not in ('awaiting_confirmation','transfer_reported') then
    raise exception 'حالة الطلب لا تسمح برفع إيصال جديد.';
  end if;
  if v_order.transfer_receipt_path is not null then
    raise exception 'يوجد إيصال مسجل لهذا الطلب بالفعل. تواصل مع الدعم إذا احتجت إلى استبداله.';
  end if;

  if not exists (
    select 1 from storage.objects so
    where so.bucket_id = 'velnora-transfer-receipts'
      and so.name = p_object_path
  ) then
    raise exception 'لم نعثر على الملف المرفوع. أعد المحاولة.';
  end if;

  update public.orders
  set transfer_receipt_path = p_object_path,
      transfer_receipt_uploaded_at = now()
  where id = p_order_id;

  return jsonb_build_object(
    'id', p_order_id,
    'receipt_uploaded', true,
    'payment_status', v_order.payment_status
  );
end;
$function$;

revoke all on function public.register_transfer_receipt(bigint,text) from public, anon, authenticated;
grant execute on function public.register_transfer_receipt(bigint,text) to authenticated;

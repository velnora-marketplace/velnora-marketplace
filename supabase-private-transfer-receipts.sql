-- VELNORA private transfer receipt storage
-- Applied to Supabase production on 2026-12-08.
-- Bucket is private, limited to 5 MiB, and accepts JPEG, PNG, WebP, PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('velnora-transfer-receipts', 'velnora-transfer-receipts', false, 5242880,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update
set public=false, file_size_limit=5242880,
    allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];

drop policy if exists "customer upload own transfer receipt" on storage.objects;
create policy "customer upload own transfer receipt"
on storage.objects for insert to authenticated
with check (
  bucket_id='velnora-transfer-receipts'
  and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2] ~ '^[0-9]+$'
  and exists (
    select 1 from public.orders o
    where o.id=(storage.foldername(name))[2]::bigint
      and o.user_id=auth.uid()
      and o.payment_method='wallet_transfer'
      and o.payment_status in ('awaiting_confirmation','transfer_reported')
      and o.status='awaiting_transfer_review'
  )
);

drop policy if exists "customer read own transfer receipt" on storage.objects;
create policy "customer read own transfer receipt"
on storage.objects for select to authenticated
using (
  bucket_id='velnora-transfer-receipts'
  and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2] ~ '^[0-9]+$'
  and exists (
    select 1 from public.orders o
    where o.id=(storage.foldername(name))[2]::bigint
      and o.user_id=auth.uid()
  )
);

drop policy if exists "admin read transfer receipts" on storage.objects;
create policy "admin read transfer receipts"
on storage.objects for select to authenticated
using (
  bucket_id='velnora-transfer-receipts'
  and public.current_user_role() = 'admin'
);

-- VELNORA seller marketplace setup (run once in Supabase SQL Editor)
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '',
 phone text not null default '',
 role text not null default 'customer' check (role in ('customer','seller','admin')),
 created_at timestamptz not null default now()
);
create table if not exists public.sellers (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 store_name text not null,
 description text not null default '',
 governorate text not null default '',
 status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
 created_at timestamptz not null default now()
);
alter table public.products add column if not exists seller_id uuid references public.sellers(id) on delete set null;
alter table public.products add column if not exists approval_status text not null default 'approved';
alter table public.products add column if not exists updated_at timestamptz not null default now();
alter table public.profiles enable row level security;
alter table public.sellers enable row level security;
alter table public.products enable row level security;
do $$
declare p record;
begin
 for p in select schemaname,tablename,policyname from pg_policies where schemaname='public' and tablename in ('profiles','sellers','products')
 loop execute format('drop policy if exists %I on %I.%I',p.policyname,p.schemaname,p.tablename); end loop;
end $$;
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;
create policy "profile own read" on public.profiles for select to authenticated
using (id=auth.uid() or public.current_user_role()='admin');
create policy "profile self create" on public.profiles for insert to authenticated
with check (id=auth.uid() and role in ('customer','seller'));
create or replace function public.prevent_profile_role_escalation()
returns trigger language plpgsql set search_path=public, pg_temp
as $$
begin
 if new.role is distinct from old.role then
  if auth.uid() is null then
   if current_user not in ('postgres','service_role') then
    raise exception 'لا يمكن تغيير صلاحية الحساب من خلال الملف الشخصي';
   end if;
  elsif public.current_user_role() is distinct from 'admin'
    and not (old.role='customer' and new.role='seller') then
   raise exception 'لا يمكن تغيير صلاحية الحساب من خلال الملف الشخصي';
  end if;
 end if;
 return new;
end;
$$;
drop trigger if exists protect_profile_role_before_update on public.profiles;
drop trigger if exists protect_profile_role_trigger on public.profiles;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update of role on public.profiles
for each row execute function public.prevent_profile_role_escalation();
create policy "profile self update" on public.profiles for update to authenticated
using (id=auth.uid() or public.current_user_role()='admin')
with check (id=auth.uid() or public.current_user_role()='admin');
create policy "seller own read" on public.sellers for select to authenticated
using (user_id=auth.uid() or public.current_user_role()='admin');
create policy "seller apply" on public.sellers for insert to authenticated
with check (user_id=auth.uid() and status='pending' and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='seller'));
create policy "seller own edit" on public.sellers for update to authenticated
using (user_id=auth.uid() or public.current_user_role()='admin')
with check (public.current_user_role()='admin' or (user_id=auth.uid() and status='pending'));
create policy "public approved products" on public.products for select to anon,authenticated
using (active=true and approval_status='approved');
create policy "seller own products read" on public.products for select to authenticated
using (seller_id in (select id from public.sellers where user_id=auth.uid()) or public.current_user_role()='admin');
create policy "seller product insert pending" on public.products for insert to authenticated
with check (seller_id in (select id from public.sellers where user_id=auth.uid() and status='approved') and approval_status='pending' and active=false);
create policy "seller product update" on public.products for update to authenticated
using (seller_id in (select id from public.sellers where user_id=auth.uid()) or public.current_user_role()='admin')
with check (public.current_user_role()='admin' or (seller_id in (select id from public.sellers where user_id=auth.uid()) and approval_status='pending' and active=false));
grant select,insert,update on public.profiles,public.sellers to authenticated;
grant select on public.products to anon,authenticated;
grant insert,update,delete on public.products to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('seller-products','seller-products',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
drop policy if exists "seller images public read" on storage.objects;
drop policy if exists "seller images upload own" on storage.objects;
create policy "seller images public read" on storage.objects for select to anon,authenticated using(bucket_id='seller-products');
create policy "seller images upload own" on storage.objects for insert to authenticated
with check(bucket_id='seller-products' and (storage.foldername(name))[1]=auth.uid()::text
and exists(select 1 from public.profiles where id=auth.uid() and role='seller'));

create policy "seller delete own pending products" on public.products for delete to authenticated
using (seller_id in (select id from public.sellers where user_id=auth.uid()) and approval_status='pending' and active=false);

-- After the owner has created a seller account and confirmed its email,
-- replace OWNER_EMAIL with that exact email and run this once in SQL Editor:
-- update public.profiles set role='admin'
-- where id=(select id from auth.users where email='OWNER_EMAIL');
-- Admin review dashboard: /admin.html

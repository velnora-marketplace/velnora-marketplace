-- VELNORA checkout and order management extension
-- Run this AFTER supabase-marketplace.sql

alter table public.orders add column if not exists notes text not null default '';
alter table public.orders add column if not exists payment_method text not null default 'cod';
alter table public.orders add column if not exists status text not null default 'new';

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "velnora public create orders" on public.orders;
drop policy if exists "velnora admin read orders" on public.orders;
drop policy if exists "velnora admin update orders" on public.orders;
drop policy if exists "velnora public create order items" on public.order_items;
drop policy if exists "velnora admin read order items" on public.order_items;

create policy "velnora public create orders" on public.orders
for insert to anon, authenticated with check (
  length(trim(customer_name)) > 1
  and length(trim(phone)) >= 8
  and total >= 0
);

create policy "velnora admin read orders" on public.orders
for select to authenticated using (public.current_user_role() = 'admin');

create policy "velnora admin update orders" on public.orders
for update to authenticated using (public.current_user_role() = 'admin')
with check (public.current_user_role() = 'admin');

create policy "velnora public create order items" on public.order_items
for insert to anon, authenticated with check (
  quantity > 0 and price >= 0 and length(trim(product_name)) > 0
);

create policy "velnora admin read order items" on public.order_items
for select to authenticated using (public.current_user_role() = 'admin');

grant insert on public.orders, public.order_items to anon, authenticated;
grant select, update on public.orders to authenticated;
grant select on public.order_items to authenticated;

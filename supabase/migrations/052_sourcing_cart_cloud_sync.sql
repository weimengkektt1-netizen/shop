-- ============================================================================
-- 大马优品 MYYouPin · 052:
--   选品库进货车云端数据库同步 (sourcing_cart_items)
--   解决仅存 localStorage 导致的手机/电脑跨设备不同步、微信/无痕浏览器丢失及多标签页覆盖问题
-- ============================================================================

create table if not exists public.sourcing_cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  scope_key text not null default 'self',
  product_id uuid not null references public.sourcing_products(id) on delete cascade,
  variant_id uuid not null references public.sourcing_product_variants(id) on delete cascade,
  quantity integer not null check (quantity >= 1 and quantity <= 99999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, scope_key, product_id, variant_id)
);

create index if not exists idx_sourcing_cart_items_user_scope
  on public.sourcing_cart_items(user_id, scope_key);

create index if not exists idx_sourcing_cart_items_product
  on public.sourcing_cart_items(product_id);

create index if not exists idx_sourcing_cart_items_variant
  on public.sourcing_cart_items(variant_id);

drop trigger if exists trg_sourcing_cart_items_updated_at on public.sourcing_cart_items;
create trigger trg_sourcing_cart_items_updated_at
  before update on public.sourcing_cart_items
  for each row execute function public.set_updated_at();

alter table public.sourcing_cart_items enable row level security;

drop policy if exists "sourcing_cart_items_select_own" on public.sourcing_cart_items;
create policy "sourcing_cart_items_select_own"
  on public.sourcing_cart_items for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and public.get_my_role() in ('merchant', 'super_admin')
  );

drop policy if exists "sourcing_cart_items_insert_own" on public.sourcing_cart_items;
create policy "sourcing_cart_items_insert_own"
  on public.sourcing_cart_items for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.get_my_role() in ('merchant', 'super_admin')
  );

drop policy if exists "sourcing_cart_items_update_own" on public.sourcing_cart_items;
create policy "sourcing_cart_items_update_own"
  on public.sourcing_cart_items for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and public.get_my_role() in ('merchant', 'super_admin')
  )
  with check (
    user_id = (select auth.uid())
    and public.get_my_role() in ('merchant', 'super_admin')
  );

drop policy if exists "sourcing_cart_items_delete_own" on public.sourcing_cart_items;
create policy "sourcing_cart_items_delete_own"
  on public.sourcing_cart_items for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and public.get_my_role() in ('merchant', 'super_admin')
  );

do $$
begin
  alter publication supabase_realtime add table public.sourcing_cart_items;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ============================================================================
-- 大马优品 MYYouPin · Phase 3: 服务端角色辅助函数与严格 RLS 安全策略
-- ============================================================================

create or replace function public.get_my_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.get_my_agent_team_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.agent_teams where agent_admin_id = auth.uid() limit 1;
$$;

create or replace function public.get_my_merchant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.merchants where owner_id = auth.uid() limit 1;
$$;

-- 防止商家自行篡改所属团队、归属人或自行解封停用状态
create or replace function public.protect_merchant_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role public.user_role;
  v_jwt_role text;
begin
  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
  if v_jwt_role = 'service_role' then
    return new;
  end if;
  if auth.uid() is null and v_jwt_role is null then
    return new;
  end if;

  v_caller_role := public.get_my_role();
  if v_caller_role = 'super_admin' then
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id or new.agent_team_id is distinct from old.agent_team_id then
    raise exception '安全限制：禁止自行修改店铺归属人或所属代理团队';
  end if;

  if v_caller_role = 'merchant' and new.status is distinct from old.status then
    raise exception '安全限制：商家不可自行修改店铺审核/停用状态';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_merchant_privileged_columns on public.merchants;
create trigger trg_protect_merchant_privileged_columns
  before update on public.merchants
  for each row execute function public.protect_merchant_privileged_columns();

-- 启用全部 12 张表的 RLS
alter table public.profiles enable row level security;
alter table public.agent_teams enable row level security;
alter table public.merchants enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.shipping_addresses enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.platform_settings enable row level security;

-- 1. profiles
create policy "profiles_select_own_or_admin_or_team"
on public.profiles for select
using (
  id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.owner_id = profiles.id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

create policy "profiles_update_own_or_super_admin"
on public.profiles for update
using (id = auth.uid() or public.get_my_role() = 'super_admin')
with check (id = auth.uid() or public.get_my_role() = 'super_admin');

-- 2. agent_teams
create policy "agent_teams_select_scoped"
on public.agent_teams for select
using (
  public.get_my_role() = 'super_admin'
  or agent_admin_id = auth.uid()
);

create policy "agent_teams_super_admin_manage"
on public.agent_teams for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 3. merchants
create policy "merchants_select_public_or_scoped"
on public.merchants for select
using (
  status = 'active'
  or owner_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and agent_team_id = public.get_my_agent_team_id()
  )
);

create policy "merchants_update_scoped"
on public.merchants for update
using (
  owner_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and agent_team_id = public.get_my_agent_team_id()
  )
)
with check (
  owner_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and agent_team_id = public.get_my_agent_team_id()
  )
);

create policy "merchants_super_admin_insert_delete"
on public.merchants for insert
with check (public.get_my_role() = 'super_admin');

create policy "merchants_super_admin_delete"
on public.merchants for delete
using (public.get_my_role() = 'super_admin');

-- 4. categories
create policy "categories_public_read"
on public.categories for select
using (is_active = true or public.get_my_role() = 'super_admin');

create policy "categories_super_admin_manage"
on public.categories for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 5. products
create policy "products_select_scoped"
on public.products for select
using (
  (
    status = 'active'
    and exists (
      select 1 from public.merchants m
      where m.id = products.merchant_id and m.status = 'active'
    )
  )
  or merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = products.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

create policy "products_merchant_or_super_admin_insert"
on public.products for insert
with check (
  merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
);

create policy "products_merchant_or_super_admin_update"
on public.products for update
using (
  merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
)
with check (
  merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
);

create policy "products_merchant_or_super_admin_delete"
on public.products for delete
using (
  merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
);

-- 6. product_images
create policy "product_images_select_scoped"
on public.product_images for select
using (
  exists (
    select 1 from public.products p
    where p.id = product_images.product_id
      and (
        p.status = 'active'
        or p.merchant_id = public.get_my_merchant_id()
        or public.get_my_role() = 'super_admin'
        or (
          public.get_my_role() = 'agent_admin'
          and exists (
            select 1 from public.merchants m
            where m.id = p.merchant_id
              and m.agent_team_id = public.get_my_agent_team_id()
          )
        )
      )
  )
);

create policy "product_images_merchant_or_super_admin_manage"
on public.product_images for all
using (
  public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.products p
    where p.id = product_images.product_id
      and p.merchant_id = public.get_my_merchant_id()
  )
)
with check (
  public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.products p
    where p.id = product_images.product_id
      and p.merchant_id = public.get_my_merchant_id()
  )
);

-- 7. carts
create policy "carts_owner_manage"
on public.carts for all
using (buyer_id = auth.uid())
with check (buyer_id = auth.uid());

-- 8. cart_items
create policy "cart_items_owner_manage"
on public.cart_items for all
using (
  exists (
    select 1 from public.carts c
    where c.id = cart_items.cart_id and c.buyer_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.carts c
    where c.id = cart_items.cart_id and c.buyer_id = auth.uid()
  )
);

-- 9. shipping_addresses
create policy "shipping_addresses_owner_manage"
on public.shipping_addresses for all
using (buyer_id = auth.uid())
with check (buyer_id = auth.uid());

-- 10. orders (仅通过 place_order RPC 创建，按角色隔离读取与更新)
create policy "orders_select_scoped"
on public.orders for select
using (
  buyer_id = auth.uid()
  or merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and agent_team_id = public.get_my_agent_team_id()
  )
);

create policy "orders_merchant_or_super_admin_update"
on public.orders for update
using (
  merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
)
with check (
  merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
);

-- 11. order_items
create policy "order_items_select_scoped"
on public.order_items for select
using (
  exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and (
        o.buyer_id = auth.uid()
        or o.merchant_id = public.get_my_merchant_id()
        or public.get_my_role() = 'super_admin'
        or (
          public.get_my_role() = 'agent_admin'
          and o.agent_team_id = public.get_my_agent_team_id()
        )
      )
  )
);

-- 12. platform_settings
create policy "platform_settings_public_read"
on public.platform_settings for select
using (true);

create policy "platform_settings_super_admin_update"
on public.platform_settings for update
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- Storage bucket for product & store images
insert into storage.buckets (id, name, public)
values ('marketplace-media', 'marketplace-media', true)
on conflict (id) do nothing;

create policy "marketplace_media_public_read"
on storage.objects for select
using (bucket_id = 'marketplace-media');

create policy "marketplace_media_staff_upload"
on storage.objects for insert
with check (
  bucket_id = 'marketplace-media'
  and auth.role() = 'authenticated'
  and public.get_my_role() in ('merchant', 'super_admin')
);

create policy "marketplace_media_staff_delete"
on storage.objects for delete
using (
  bucket_id = 'marketplace-media'
  and (
    public.get_my_role() = 'super_admin'
    or (
      public.get_my_role() = 'merchant'
      and (storage.foldername(name))[1] = auth.uid()::text
    )
  )
);

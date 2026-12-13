-- Merchant sourcing catalog with wallet-only purchasing and atomic inventory transfer.

create table if not exists public.sourcing_products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  sku text,
  description text not null default '',
  original_price_myr numeric(12,2) not null check (original_price_myr > 0),
  suggested_sale_price_myr numeric(12,2) not null
    check (suggested_sale_price_myr >= original_price_myr),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0),
  weight_grams integer not null default 500 check (weight_grams >= 0),
  video_url text not null default '',
  specs_json jsonb not null default '[]'::jsonb check (jsonb_typeof(specs_json) = 'array'),
  status public.product_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sourcing_products_status
  on public.sourcing_products(status, created_at desc);
create index if not exists idx_sourcing_products_category
  on public.sourcing_products(category_id);

drop trigger if exists trg_sourcing_products_updated_at on public.sourcing_products;
create trigger trg_sourcing_products_updated_at
  before update on public.sourcing_products
  for each row execute function public.set_updated_at();

alter table public.sourcing_products enable row level security;

drop policy if exists "sourcing_products_select_roles" on public.sourcing_products;
create policy "sourcing_products_select_roles"
on public.sourcing_products for select
using (
  (
    public.get_my_role() in ('super_admin', 'agent_admin')
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.account_status = 'active'
    )
  )
  or (
    public.get_my_role() = 'merchant'
    and status = 'active'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.account_status = 'active'
    )
  )
);

drop policy if exists "sourcing_products_staff_manage" on public.sourcing_products;
create policy "sourcing_products_staff_manage"
on public.sourcing_products for all
using (
  public.get_my_role() in ('super_admin', 'agent_admin')
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  )
)
with check (
  public.get_my_role() in ('super_admin', 'agent_admin')
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  )
);

create table if not exists public.sourcing_product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.sourcing_products(id) on delete cascade,
  image_url text not null,
  alt_text text not null default '',
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_sourcing_product_images_product
  on public.sourcing_product_images(product_id, sort_order);

alter table public.sourcing_product_images enable row level security;

drop policy if exists "sourcing_product_images_select_roles" on public.sourcing_product_images;
create policy "sourcing_product_images_select_roles"
on public.sourcing_product_images for select
using (
  exists (
    select 1
    from public.sourcing_products sp
    where sp.id = sourcing_product_images.product_id
      and (
        (
          public.get_my_role() in ('super_admin', 'agent_admin')
          and exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.account_status = 'active'
          )
        )
        or (
          public.get_my_role() = 'merchant'
          and sp.status = 'active'
          and exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.account_status = 'active'
          )
        )
      )
  )
);

drop policy if exists "sourcing_product_images_staff_manage" on public.sourcing_product_images;
create policy "sourcing_product_images_staff_manage"
on public.sourcing_product_images for all
using (
  public.get_my_role() in ('super_admin', 'agent_admin')
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  )
)
with check (
  public.get_my_role() in ('super_admin', 'agent_admin')
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  )
);

create table if not exists public.sourcing_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  request_id uuid not null,
  merchant_id uuid not null references public.merchants(id) on delete restrict,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  total_myr numeric(12,2) not null check (total_myr > 0),
  request_snapshot jsonb not null,
  status text not null default 'paid' check (status in ('paid', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (merchant_id, request_id)
);

create index if not exists idx_sourcing_orders_merchant_created
  on public.sourcing_orders(merchant_id, created_at desc);

alter table public.sourcing_orders enable row level security;

drop policy if exists "sourcing_orders_select_scoped" on public.sourcing_orders;
create policy "sourcing_orders_select_scoped"
on public.sourcing_orders for select
using (
  buyer_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1
      from public.merchants m
      where m.id = sourcing_orders.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

create table if not exists public.sourcing_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sourcing_orders(id) on delete cascade,
  sourcing_product_id uuid references public.sourcing_products(id) on delete set null,
  store_product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  sku_snapshot text not null default '',
  quantity integer not null check (quantity > 0),
  unit_price_myr numeric(12,2) not null check (unit_price_myr > 0),
  line_total_myr numeric(12,2) not null check (line_total_myr > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_sourcing_order_items_order
  on public.sourcing_order_items(order_id);

alter table public.sourcing_order_items enable row level security;

drop policy if exists "sourcing_order_items_select_scoped" on public.sourcing_order_items;
create policy "sourcing_order_items_select_scoped"
on public.sourcing_order_items for select
using (
  exists (
    select 1
    from public.sourcing_orders so
    where so.id = sourcing_order_items.order_id
      and (
        so.buyer_id = auth.uid()
        or public.get_my_role() = 'super_admin'
        or (
          public.get_my_role() = 'agent_admin'
          and exists (
            select 1
            from public.merchants m
            where m.id = so.merchant_id
              and m.agent_team_id = public.get_my_agent_team_id()
          )
        )
      )
  )
);

alter table public.products
  add column if not exists sourcing_product_id uuid
  references public.sourcing_products(id) on delete set null;

create unique index if not exists idx_products_merchant_sourcing_product
  on public.products(merchant_id, sourcing_product_id)
  where sourcing_product_id is not null;

create or replace function public.guard_sourcing_product_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('app.allow_sourcing_purchase', true) is distinct from 'true' then
    if tg_op = 'INSERT' and new.sourcing_product_id is not null then
      raise exception '选品库商品必须通过钱包进货流程添加';
    end if;
    if tg_op = 'UPDATE' and new.sourcing_product_id is distinct from old.sourcing_product_id then
      raise exception '选品库商品关联只能由进货流程修改';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_sourcing_product_link on public.products;
create trigger trg_guard_sourcing_product_link
  before insert or update of sourcing_product_id on public.products
  for each row execute function public.guard_sourcing_product_link();

-- Agents can upload sourcing-catalog images using their authenticated account.
drop policy if exists "marketplace_media_staff_upload" on storage.objects;
create policy "marketplace_media_staff_upload"
on storage.objects for insert
with check (
  bucket_id = 'marketplace-media'
  and auth.role() = 'authenticated'
  and public.get_my_role() in ('merchant', 'super_admin', 'agent_admin')
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  )
);

create or replace function public.purchase_sourcing_products(
  p_items jsonb,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_account_status public.account_status;
  v_merchant_id uuid;
  v_wallet public.wallets%rowtype;
  v_order public.sourcing_orders%rowtype;
  v_source public.sourcing_products%rowtype;
  v_item record;
  v_store_product_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_total numeric(12,2) := 0;
  v_quantity integer;
  v_cart_snapshot jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception '只有已登录商家可以购买选品库商品';
  end if;
  select role, account_status into v_role, v_account_status
  from public.profiles
  where id = v_uid;
  if v_role is distinct from 'merchant' or v_account_status is distinct from 'active' then
    raise exception '只有已登录商家可以购买选品库商品';
  end if;
  if p_request_id is null then
    raise exception '进货请求编号不能为空';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception '进货车商品数量无效';
  end if;

  select id into v_merchant_id
  from public.merchants
  where owner_id = v_uid and status = 'active';
  if v_merchant_id is null then
    raise exception '未找到已启用的商家店铺';
  end if;

  for v_item in
    select
      (item.value ->> 'product_id')::uuid as product_id,
      sum((item.value ->> 'quantity')::numeric) as quantity,
      min((item.value ->> 'expected_unit_price_myr')::numeric) as expected_unit_price_myr,
      count(distinct (item.value ->> 'expected_unit_price_myr')::numeric) as quote_count
    from jsonb_array_elements(p_items) as item(value)
    group by (item.value ->> 'product_id')::uuid
    order by (item.value ->> 'product_id')::uuid
  loop
    if v_item.product_id is null
       or v_item.quantity is null
       or v_item.quantity <> trunc(v_item.quantity)
       or v_item.quantity < 1
       or v_item.quantity > 999
       or v_item.quote_count <> 1
       or v_item.expected_unit_price_myr is null then
      raise exception '进货车商品或数量格式无效';
    end if;
    v_cart_snapshot := v_cart_snapshot || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_item.product_id,
        'quantity', v_item.quantity,
        'expected_unit_price_myr', v_item.expected_unit_price_myr
      )
    );
  end loop;

  select * into v_order
  from public.sourcing_orders
  where merchant_id = v_merchant_id and request_id = p_request_id;
  if found then
    if v_order.request_snapshot <> v_cart_snapshot then
      raise exception '进货请求编号已用于其他购物车，请刷新后重试';
    end if;
    select * into v_wallet from public.wallets where user_id = v_uid;
    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'total_myr', v_order.total_myr,
      'balance_myr', coalesce(v_wallet.balance_myr, 0)
    );
  end if;

  insert into public.wallets (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;
  select * into v_wallet
  from public.wallets
  where user_id = v_uid
  for update;

  select * into v_order
  from public.sourcing_orders
  where merchant_id = v_merchant_id and request_id = p_request_id;
  if found then
    if v_order.request_snapshot <> v_cart_snapshot then
      raise exception '进货请求编号已用于其他购物车，请刷新后重试';
    end if;
    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'total_myr', v_order.total_myr,
      'balance_myr', v_wallet.balance_myr
    );
  end if;

  for v_item in
    select
      (item.value ->> 'product_id')::uuid as product_id,
      sum((item.value ->> 'quantity')::numeric) as quantity,
      min((item.value ->> 'expected_unit_price_myr')::numeric) as expected_unit_price_myr
    from jsonb_array_elements(p_items) as item(value)
    group by (item.value ->> 'product_id')::uuid
    order by (item.value ->> 'product_id')::uuid
  loop
    v_quantity := v_item.quantity::integer;
    select * into v_source
    from public.sourcing_products
    where id = v_item.product_id and status = 'active'
    for update;
    if not found then
      raise exception '选品商品已下架或不存在，请刷新后重试';
    end if;
    if v_source.original_price_myr <> v_item.expected_unit_price_myr then
      raise exception '选品商品进货价已调整，请刷新购物车确认新价格';
    end if;
    if v_source.stock_qty < v_quantity then
      raise exception '商品「%」库存不足，剩余 % 件', v_source.name, v_source.stock_qty;
    end if;
    v_total := v_total + v_source.original_price_myr * v_quantity;
  end loop;

  if v_wallet.balance_myr < v_total then
    raise exception '平台钱包余额不足（当前 RM %，本次进货需 RM %），请先充值',
      v_wallet.balance_myr, v_total;
  end if;

  v_order_number := 'SC' || to_char(clock_timestamp(), 'YYMMDDHH24MISS')
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.sourcing_orders (
    order_number, request_id, merchant_id, buyer_id, total_myr, request_snapshot
  )
  values (
    v_order_number, p_request_id, v_merchant_id, v_uid, v_total, v_cart_snapshot
  )
  returning id into v_order_id;

  update public.wallets
  set balance_myr = balance_myr - v_total,
      total_spent_myr = total_spent_myr + v_total
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_myr, balance_after_myr, reference_type,
    reference_id, note, created_by
  )
  values (
    v_uid, 'purchase', -v_total, v_wallet.balance_myr, 'sourcing_order',
    v_order_id, '选品库商家进货：' || v_order_number, v_uid
  );

  perform set_config('app.allow_sourcing_purchase', 'true', true);

  for v_item in
    select
      (item.value ->> 'product_id')::uuid as product_id,
      sum((item.value ->> 'quantity')::numeric)::integer as quantity
    from jsonb_array_elements(p_items) as item(value)
    group by (item.value ->> 'product_id')::uuid
    order by (item.value ->> 'product_id')::uuid
  loop
    v_quantity := v_item.quantity;
    select * into v_source
    from public.sourcing_products
    where id = v_item.product_id;

    update public.sourcing_products
    set stock_qty = stock_qty - v_quantity
    where id = v_source.id;

    select id into v_store_product_id
    from public.products
    where merchant_id = v_merchant_id
      and sourcing_product_id = v_source.id
    for update;

    if v_store_product_id is null then
      insert into public.products (
        merchant_id, category_id, name, slug, sku, description, price_myr,
        stock_qty, low_stock_threshold, weight_grams, video_url, specs_json,
        status, sourcing_product_id
      )
      values (
        v_merchant_id, v_source.category_id, v_source.name,
        'source-' || replace(v_source.id::text, '-', '') || '-' || replace(v_merchant_id::text, '-', ''),
        v_source.sku, v_source.description, v_source.suggested_sale_price_myr,
        v_quantity, v_source.low_stock_threshold, v_source.weight_grams,
        v_source.video_url, v_source.specs_json, 'active', v_source.id
      )
      returning id into v_store_product_id;

      insert into public.product_images (
        product_id, image_url, alt_text, is_primary, sort_order
      )
      select v_store_product_id, image_url, alt_text, is_primary, sort_order
      from public.sourcing_product_images
      where product_id = v_source.id
      order by sort_order, created_at;
    else
      update public.products
      set stock_qty = stock_qty + v_quantity
      where id = v_store_product_id;
    end if;

    insert into public.sourcing_order_items (
      order_id, sourcing_product_id, store_product_id, product_name_snapshot,
      sku_snapshot, quantity, unit_price_myr, line_total_myr
    )
    values (
      v_order_id, v_source.id, v_store_product_id, v_source.name,
      coalesce(v_source.sku, ''), v_quantity, v_source.original_price_myr,
      v_source.original_price_myr * v_quantity
    );
  end loop;

  return jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_myr', v_total,
    'balance_myr', v_wallet.balance_myr
  );
end;
$$;

revoke all on function public.purchase_sourcing_products(jsonb, uuid) from public;
grant execute on function public.purchase_sourcing_products(jsonb, uuid) to authenticated;

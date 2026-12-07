-- ============================================================================
-- 大马优品 MYYouPin · Phase 2: 核心数据库表结构 (12 张核心表)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 角色与状态枚举
do $$ begin
  create type public.user_role as enum ('super_admin', 'agent_admin', 'merchant', 'buyer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('active', 'suspended', 'pending');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.product_status as enum ('active', 'draft', 'archived', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled');
exception when duplicate_object then null; end $$;

-- 通用 updated_at 触发函数
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. profiles (绑定 auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text not null default '',
  avatar_url text,
  role public.user_role not null default 'buyer',
  account_status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_status on public.profiles(account_status);
create unique index if not exists idx_profiles_email_lower on public.profiles(lower(email));

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. agent_teams (代理团队，每位代理管理员对应唯一团队)
create table if not exists public.agent_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  agent_admin_id uuid not null unique references public.profiles(id) on delete restrict,
  region text not null default 'Klang Valley',
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_agent_teams_admin on public.agent_teams(agent_admin_id);

create trigger trg_agent_teams_updated_at
  before update on public.agent_teams
  for each row execute function public.set_updated_at();

-- 3. merchants (入驻商家，可归属于某个 agent_team)
create table if not exists public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete restrict,
  agent_team_id uuid references public.agent_teams(id) on delete set null,
  store_name text not null,
  slug text not null unique,
  description text not null default '',
  logo_url text,
  banner_url text,
  ssm_registration_no text,
  state text not null default 'W.P. Kuala Lumpur',
  city text not null default 'Kuala Lumpur',
  status public.account_status not null default 'active',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_merchants_owner on public.merchants(owner_id);
create index if not exists idx_merchants_team on public.merchants(agent_team_id);
create index if not exists idx_merchants_status on public.merchants(status);

create trigger trg_merchants_updated_at
  before update on public.merchants
  for each row execute function public.set_updated_at();

-- 4. categories (商品分类)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  icon text default 'tag',
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_active_sort on public.categories(is_active, sort_order);

create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- 5. products (商品主表，单位 MYR)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  sku text,
  description text not null default '',
  price_myr numeric(12,2) not null check (price_myr >= 0),
  compare_at_price_myr numeric(12,2) check (compare_at_price_myr is null or compare_at_price_myr >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0),
  weight_grams integer not null default 500 check (weight_grams >= 0),
  status public.product_status not null default 'active',
  sold_count integer not null default 0 check (sold_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_merchant on public.products(merchant_id);
create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_status on public.products(status);
create index if not exists idx_products_sold on public.products(sold_count desc);

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- 6. product_images (商品多图)
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  image_url text not null,
  alt_text text default '',
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_images_product on public.product_images(product_id, sort_order);

-- 7. carts (买家购物车主表)
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

-- 8. cart_items (购物车明细)
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, product_id)
);

create index if not exists idx_cart_items_cart on public.cart_items(cart_id);

create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

-- 9. shipping_addresses (马来西亚收货地址)
create table if not exists public.shipping_addresses (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  recipient_name text not null,
  phone text not null,
  address_line_1 text not null,
  address_line_2 text default '',
  postcode text not null check (postcode ~ '^\d{5}$'),
  city text not null,
  state text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shipping_addresses_buyer on public.shipping_addresses(buyer_id);

create trigger trg_shipping_addresses_updated_at
  before update on public.shipping_addresses
  for each row execute function public.set_updated_at();

-- 10. orders (商家维度订单，带 agent_team_id 归属快照)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  merchant_id uuid not null references public.merchants(id) on delete restrict,
  agent_team_id uuid references public.agent_teams(id) on delete set null,
  shipping_address_id uuid references public.shipping_addresses(id) on delete set null,
  shipping_snapshot jsonb not null,
  payment_method text not null default 'fpx',
  payment_status text not null default 'paid',
  order_status public.order_status not null default 'paid',
  subtotal_myr numeric(12,2) not null check (subtotal_myr >= 0),
  shipping_fee_myr numeric(12,2) not null check (shipping_fee_myr >= 0),
  total_myr numeric(12,2) not null check (total_myr >= 0),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_buyer on public.orders(buyer_id, created_at desc);
create index if not exists idx_orders_merchant on public.orders(merchant_id, created_at desc);
create index if not exists idx_orders_team on public.orders(agent_team_id, created_at desc);
create index if not exists idx_orders_status on public.orders(order_status);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- 11. order_items (订单商品快照明细)
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  merchant_id uuid not null references public.merchants(id) on delete restrict,
  product_name_snapshot text not null,
  unit_price_myr numeric(12,2) not null check (unit_price_myr >= 0),
  quantity integer not null check (quantity > 0),
  line_total_myr numeric(12,2) not null check (line_total_myr >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items(order_id);
create index if not exists idx_order_items_merchant on public.order_items(merchant_id);

-- 12. platform_settings (平台全局设置，单行配置表)
create table if not exists public.platform_settings (
  id integer primary key default 1 check (id = 1),
  platform_name text not null default '大马优品 MYYouPin',
  default_currency text not null default 'MYR',
  free_shipping_threshold_myr numeric(12,2) not null default 69.00,
  west_my_shipping_fee_myr numeric(12,2) not null default 8.00,
  east_my_shipping_fee_myr numeric(12,2) not null default 15.00,
  platform_commission_pct numeric(5,2) not null default 5.00,
  support_email text not null default 'support@myyoupin.my',
  maintenance_mode boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger trg_platform_settings_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

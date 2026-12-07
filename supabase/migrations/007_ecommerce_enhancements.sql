-- ============================================================================
-- 大马优品 MYYouPin · Phase 8: 商城完整电商功能增强
-- 包含：商品评分评价 + 商家回复、心愿单收藏、平台优惠券核销、物流运单与买家退单/确认收货
-- ============================================================================

-- 1. 扩展 products 与 orders 字段
alter table public.products
  add column if not exists rating_avg numeric(3,2) not null default 0,
  add column if not exists review_count integer not null default 0;

alter table public.orders
  add column if not exists voucher_code text,
  add column if not exists discount_myr numeric(12,2) not null default 0 check (discount_myr >= 0),
  add column if not exists courier_name text default '',
  add column if not exists tracking_number text default '',
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz;

-- 2. 商品评价表 (product_reviews) —— 仅真实购买过该商品的买家可评价
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  merchant_reply text default '',
  merchant_replied_at timestamptz,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, product_id, buyer_id)
);

create index if not exists idx_product_reviews_product on public.product_reviews(product_id, created_at desc);
create index if not exists idx_product_reviews_merchant on public.product_reviews(merchant_id, created_at desc);

drop trigger if exists trg_product_reviews_updated_at on public.product_reviews;
create trigger trg_product_reviews_updated_at
  before update on public.product_reviews
  for each row execute function public.set_updated_at();

-- 自动汇总商品平均分与评价数
create or replace function public.sync_product_rating_stats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product_id uuid;
begin
  v_product_id := coalesce(new.product_id, old.product_id);

  update public.products
  set
    rating_avg = coalesce(
      (select round(avg(rating)::numeric, 2) from public.product_reviews where product_id = v_product_id and is_visible = true),
      0
    ),
    review_count = (
      select count(*) from public.product_reviews where product_id = v_product_id and is_visible = true
    )
  where id = v_product_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_product_rating_stats on public.product_reviews;
create trigger trg_sync_product_rating_stats
  after insert or update or delete on public.product_reviews
  for each row execute function public.sync_product_rating_stats();

-- 防止买家伪造 merchant_reply 或商家篡改买家评分/评论
create or replace function public.protect_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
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

  v_role := public.get_my_role();
  if v_role = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- 校验该订单确属当前买家、已包含该商品且未取消
    if not exists (
      select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.id = new.order_id
        and o.buyer_id = auth.uid()
        and o.order_status <> 'cancelled'
        and oi.product_id = new.product_id
    ) then
      raise exception '仅已购买该商品的买家可发表评价';
    end if;

    new.buyer_id := auth.uid();
    new.merchant_id := (select merchant_id from public.products where id = new.product_id);
    new.merchant_reply := '';
    new.merchant_replied_at := null;
    new.is_visible := true;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if auth.uid() = old.buyer_id then
      new.merchant_reply := old.merchant_reply;
      new.merchant_replied_at := old.merchant_replied_at;
      new.is_visible := old.is_visible;
      return new;
    end if;

    if old.merchant_id = public.get_my_merchant_id() then
      new.rating := old.rating;
      new.comment := old.comment;
      new.is_visible := old.is_visible;
      if new.merchant_reply is distinct from old.merchant_reply then
        new.merchant_replied_at := now();
      end if;
      return new;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_review_fields on public.product_reviews;
create trigger trg_protect_review_fields
  before insert or update on public.product_reviews
  for each row execute function public.protect_review_fields();

alter table public.product_reviews enable row level security;

create policy "product_reviews_select_visible_or_scoped"
on public.product_reviews for select
using (
  is_visible = true
  or buyer_id = auth.uid()
  or merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
);

create policy "product_reviews_buyer_insert"
on public.product_reviews for insert
with check (buyer_id = auth.uid());

create policy "product_reviews_update_scoped"
on public.product_reviews for update
using (
  buyer_id = auth.uid()
  or merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
)
with check (
  buyer_id = auth.uid()
  or merchant_id = public.get_my_merchant_id()
  or public.get_my_role() = 'super_admin'
);

-- 3. 心愿单 / 商品收藏表 (wishlists)
create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (buyer_id, product_id)
);

create index if not exists idx_wishlists_buyer on public.wishlists(buyer_id, created_at desc);

alter table public.wishlists enable row level security;

create policy "wishlists_owner_manage"
on public.wishlists for all
using (buyer_id = auth.uid())
with check (buyer_id = auth.uid());

-- 4. 平台优惠券表 (vouchers)
create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null default '',
  discount_type text not null check (discount_type in ('fixed', 'percent')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  min_spend_myr numeric(12,2) not null default 0 check (min_spend_myr >= 0),
  max_discount_myr numeric(12,2) check (max_discount_myr is null or max_discount_myr >= 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  used_count integer not null default 0 check (used_count >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_vouchers_updated_at on public.vouchers;
create trigger trg_vouchers_updated_at
  before update on public.vouchers
  for each row execute function public.set_updated_at();

alter table public.vouchers enable row level security;

create policy "vouchers_public_read_active"
on public.vouchers for select
using (is_active = true or public.get_my_role() = 'super_admin');

create policy "vouchers_super_admin_manage"
on public.vouchers for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 默认种子优惠券（可由超级管理员在后台增删改）
insert into public.vouchers (code, title, description, discount_type, discount_value, min_spend_myr, max_discount_myr, is_active)
values
  ('MY88', '全站满 RM 88 立减 RM 10', '适用于大马优品全站商品，满 RM 88 即可使用', 'fixed', 10.00, 88.00, 10.00, true),
  ('WELCOME10', '新客专享 9 折优惠券', '全站商品享 9 折优惠，单笔最高立减 RM 20', 'percent', 10.00, 30.00, 20.00, true)
on conflict (code) do nothing;

-- 5. 升级 place_order RPC 支持优惠券服务端校验与核销（先移除旧4参重载版本避免 PostgREST 歧义）
drop function if exists public.place_order(uuid, jsonb, text, text);

create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default null,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_voucher_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_buyer_id uuid;
  v_buyer_status public.account_status;
  v_cart_id uuid;
  v_settings record;
  v_voucher record;
  v_has_voucher boolean := false;
  v_cart_total numeric(12,2) := 0;
  v_total_discount numeric(12,2) := 0;
  v_remaining_discount numeric(12,2) := 0;
  v_order_discount numeric(12,2) := 0;
  v_state text;
  v_is_east boolean;
  v_merchant_rec record;
  v_item_rec record;
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(12,2);
  v_shipping_fee numeric(12,2);
  v_total numeric(12,2);
  v_created_orders jsonb := '[]'::jsonb;
  v_order_status public.order_status;
  v_payment_status text;
  v_item_count integer := 0;
  v_merchant_count integer := 0;
  v_merchant_idx integer := 0;
begin
  v_buyer_id := auth.uid();
  if v_buyer_id is null then
    raise exception '请先登录后再下单';
  end if;

  select account_status into v_buyer_status
  from public.profiles
  where id = v_buyer_id;

  if v_buyer_status is distinct from 'active' then
    raise exception '当前账号状态不可下单';
  end if;

  if p_shipping_snapshot is null or coalesce(p_shipping_snapshot->>'recipient_name', '') = '' then
    raise exception '请提供完整的马来西亚收货地址';
  end if;

  if coalesce(p_shipping_snapshot->>'postcode', '') !~ '^\d{5}$' then
    raise exception '马来西亚邮编必须为 5 位数字';
  end if;

  v_state := coalesce(p_shipping_snapshot->>'state', 'W.P. Kuala Lumpur');
  v_is_east := v_state in ('Sabah', 'Sarawak', 'W.P. Labuan');

  select id into v_cart_id
  from public.carts
  where buyer_id = v_buyer_id;

  if v_cart_id is null then
    raise exception '购物车不存在或为空';
  end if;

  select count(*) into v_item_count
  from public.cart_items
  where cart_id = v_cart_id;

  if v_item_count = 0 then
    raise exception '购物车为空，无法创建订单';
  end if;

  -- 计算整车金额用于校验优惠券门槛
  select coalesce(sum(p.price_myr * ci.quantity), 0), count(distinct p.merchant_id)
  into v_cart_total, v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = v_cart_id;

  if nullif(trim(coalesce(p_voucher_code, '')), '') is not null then
    select * into v_voucher
    from public.vouchers
    where upper(code) = upper(trim(p_voucher_code))
      and is_active = true
    for update;

    if not found then
      raise exception '优惠码无效或已停用';
    end if;
    if v_voucher.starts_at > now() then
      raise exception '该优惠券尚未开始生效';
    end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at < now() then
      raise exception '该优惠券已过期';
    end if;
    if v_voucher.usage_limit is not null and v_voucher.used_count >= v_voucher.usage_limit then
      raise exception '该优惠券已被领完';
    end if;
    if v_cart_total < v_voucher.min_spend_myr then
      raise exception '未达到优惠券最低消费门槛 RM %', v_voucher.min_spend_myr;
    end if;

    if v_voucher.discount_type = 'fixed' then
      v_total_discount := least(v_voucher.discount_value, v_cart_total);
    else
      v_total_discount := round((v_cart_total * v_voucher.discount_value / 100.0)::numeric, 2);
      if v_voucher.max_discount_myr is not null then
        v_total_discount := least(v_total_discount, v_voucher.max_discount_myr);
      end if;
      v_total_discount := least(v_total_discount, v_cart_total);
    end if;

    v_has_voucher := true;
    v_remaining_discount := v_total_discount;
  end if;

  select * into v_settings
  from public.platform_settings
  where id = 1;

  if p_payment_method = 'cod' then
    v_order_status := 'processing';
    v_payment_status := 'cod_pending';
  else
    v_order_status := 'paid';
    v_payment_status := 'paid';
  end if;

  for v_merchant_rec in
    select distinct m.id as merchant_id, m.agent_team_id, m.status as merchant_status, m.store_name
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    join public.merchants m on m.id = p.merchant_id
    where ci.cart_id = v_cart_id
  loop
    v_merchant_idx := v_merchant_idx + 1;
    if v_merchant_rec.merchant_status <> 'active' then
      raise exception '商家“%”当前已暂停营业，请先移除相关商品', v_merchant_rec.store_name;
    end if;

    v_subtotal := 0;

    for v_item_rec in
      select ci.id as cart_item_id, ci.quantity, p.id as product_id, p.name, p.price_myr, p.stock_qty, p.status
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id
        and p.merchant_id = v_merchant_rec.merchant_id
      for update of p
    loop
      if v_item_rec.status <> 'active' then
        raise exception '商品“%”已下架，请先从购物车移除', v_item_rec.name;
      end if;

      if v_item_rec.stock_qty < v_item_rec.quantity then
        raise exception '商品“%”库存不足（仅剩 % 件）', v_item_rec.name, v_item_rec.stock_qty;
      end if;

      v_subtotal := v_subtotal + (v_item_rec.price_myr * v_item_rec.quantity);
    end loop;

    if v_subtotal >= coalesce(v_settings.free_shipping_threshold_myr, 69)
       and coalesce(v_settings.free_shipping_threshold_myr, 69) > 0 then
      v_shipping_fee := 0;
    elsif v_is_east then
      v_shipping_fee := coalesce(v_settings.east_my_shipping_fee_myr, 15);
    else
      v_shipping_fee := coalesce(v_settings.west_my_shipping_fee_myr, 8);
    end if;

    v_order_discount := 0;
    if v_has_voucher and v_cart_total > 0 then
      if v_merchant_idx = v_merchant_count then
        v_order_discount := least(v_remaining_discount, v_subtotal);
      else
        v_order_discount := least(round((v_total_discount * (v_subtotal / v_cart_total))::numeric, 2), v_subtotal);
        v_remaining_discount := greatest(0, v_remaining_discount - v_order_discount);
      end if;
    end if;

    v_total := greatest(0, v_subtotal - v_order_discount) + v_shipping_fee;
    v_order_number := 'MY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    insert into public.orders (
      order_number,
      buyer_id,
      merchant_id,
      agent_team_id,
      shipping_address_id,
      shipping_snapshot,
      payment_method,
      payment_status,
      order_status,
      subtotal_myr,
      shipping_fee_myr,
      discount_myr,
      voucher_code,
      total_myr,
      notes
    )
    values (
      v_order_number,
      v_buyer_id,
      v_merchant_rec.merchant_id,
      v_merchant_rec.agent_team_id,
      p_address_id,
      p_shipping_snapshot,
      coalesce(p_payment_method, 'fpx'),
      v_payment_status,
      v_order_status,
      v_subtotal,
      v_shipping_fee,
      v_order_discount,
      case when v_has_voucher then upper(v_voucher.code) else null end,
      v_total,
      coalesce(p_notes, '')
    )
    returning id into v_order_id;

    for v_item_rec in
      select ci.quantity, p.id as product_id, p.name, p.price_myr
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id
        and p.merchant_id = v_merchant_rec.merchant_id
    loop
      insert into public.order_items (
        order_id,
        product_id,
        merchant_id,
        product_name_snapshot,
        unit_price_myr,
        quantity,
        line_total_myr
      )
      values (
        v_order_id,
        v_item_rec.product_id,
        v_merchant_rec.merchant_id,
        v_item_rec.name,
        v_item_rec.price_myr,
        v_item_rec.quantity,
        v_item_rec.price_myr * v_item_rec.quantity
      );

      update public.products
      set stock_qty = stock_qty - v_item_rec.quantity,
          sold_count = sold_count + v_item_rec.quantity
      where id = v_item_rec.product_id;
    end loop;

    v_created_orders := v_created_orders || jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'merchant_id', v_merchant_rec.merchant_id,
      'total_myr', v_total
    );
  end loop;

  if v_has_voucher then
    update public.vouchers
    set used_count = used_count + 1
    where id = v_voucher.id;
  end if;

  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders
  );
end;
$$;

-- 6. 买家取消未发货订单（原子回退库存）与确认收货 RPC
create or replace function public.cancel_buyer_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and buyer_id = auth.uid()
  for update;

  if not found then
    raise exception '未找到该订单或无权操作';
  end if;

  if v_order.order_status not in ('pending', 'paid') then
    raise exception '商家已开始备货或已发货，当前状态无法直接取消';
  end if;

  for v_item in
    select product_id, quantity from public.order_items where order_id = p_order_id
  loop
    update public.products
    set stock_qty = stock_qty + v_item.quantity,
        sold_count = greatest(0, sold_count - v_item.quantity)
    where id = v_item.product_id;
  end loop;

  update public.orders
  set order_status = 'cancelled',
      payment_status = case when payment_status = 'paid' then 'refund_pending' else 'cancelled' end
  where id = p_order_id;

  return jsonb_build_object('success', true, 'order_status', 'cancelled');
end;
$$;

create or replace function public.confirm_buyer_delivery(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and buyer_id = auth.uid()
  for update;

  if not found then
    raise exception '未找到该订单或无权操作';
  end if;

  if v_order.order_status <> 'shipped' then
    raise exception '仅已发货订单可确认收货';
  end if;

  update public.orders
  set order_status = 'delivered',
      payment_status = 'paid',
      delivered_at = now()
  where id = p_order_id;

  return jsonb_build_object('success', true, 'order_status', 'delivered');
end;
$$;

-- ============================================================================
-- Milestone C: 多级分类 + 商品多规格 SKU + 商品视频/参数 + 商品问答(Q&A)
--            + 店铺关注 + 买家追评/媒体评价/点赞/举报 + 商品转化率统计 + 历史销量安全导入
-- ============================================================================

-- 1. 多级分类支持 (categories.parent_id 已存在，补充 level 与索引)
alter table public.categories
  add column if not exists level integer not null default 1;

create index if not exists idx_categories_parent on public.categories(parent_id, sort_order);

-- 2. 商品视频、规格参数、浏览与加购转化埋点
alter table public.products
  add column if not exists video_url text not null default '',
  add column if not exists specs_json jsonb not null default '[]'::jsonb,
  add column if not exists views_count integer not null default 0,
  add column if not exists cart_adds_count integer not null default 0;

-- 3. 商品多规格 / SKU 变体表
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  option_name text not null default '规格',
  option_value text not null,
  sku text not null default '',
  price_myr numeric(12,2) not null check (price_myr >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  weight_grams integer check (weight_grams is null or weight_grams > 0),
  image_url text not null default '',
  sort_order integer not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_variants_product on public.product_variants(product_id, sort_order);
create index if not exists idx_product_variants_merchant on public.product_variants(merchant_id);

drop trigger if exists trg_product_variants_updated_at on public.product_variants;
create trigger trg_product_variants_updated_at
  before update on public.product_variants
  for each row execute function public.set_updated_at();

alter table public.product_variants enable row level security;

drop policy if exists "product_variants_public_select" on public.product_variants;
create policy "product_variants_public_select"
  on public.product_variants for select using (true);

drop policy if exists "product_variants_merchant_all" on public.product_variants;
create policy "product_variants_merchant_all"
  on public.product_variants for all
  using (
    public.get_my_role() = 'super_admin'
    or merchant_id = public.get_my_merchant_id()
  )
  with check (
    public.get_my_role() = 'super_admin'
    or merchant_id = public.get_my_merchant_id()
  );

-- 购物车与订单明细支持记录所选规格变体
alter table public.cart_items
  drop constraint if exists cart_items_cart_id_product_id_key;

alter table public.cart_items
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null,
  add column if not exists variant_label text not null default '';

drop index if exists idx_cart_items_unique_variant;
create unique index if not exists idx_cart_items_unique_variant
  on public.cart_items (cart_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.order_items
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null,
  add column if not exists variant_label text not null default '';

-- 4. 升级 place_order 支持产品变体价格、重量与原子库存扣减
create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_voucher_code text default null,
  p_idempotency_key text default null,
  p_courier_code text default 'poslaju'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_buyer_id uuid;
  v_buyer_status public.account_status;
  v_existing_orders jsonb;
  v_cart_id uuid;
  v_settings record;
  v_voucher public.vouchers%rowtype;
  v_voucher_id uuid;
  v_voucher_code text := null;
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
  v_order_ids uuid[] := '{}';
  v_order_number text;
  v_subtotal numeric(12,2);
  v_order_weight_grams integer := 0;
  v_extra_kg integer := 0;
  v_shipping_fee numeric(12,2);
  v_free_threshold numeric(12,2);
  v_carrier_code text := coalesce(nullif(trim(coalesce(p_courier_code, '')), ''), 'poslaju');
  v_carrier_name text := 'Pos Laju';
  v_west_base numeric(12,2) := 8.00;
  v_west_per_kg numeric(12,2) := 2.50;
  v_east_base numeric(12,2) := 15.00;
  v_east_per_kg numeric(12,2) := 6.00;
  v_carrier_free_threshold numeric(12,2) := null;
  v_total numeric(12,2);
  v_grand_total numeric(12,2) := 0;
  v_created_orders jsonb := '[]'::jsonb;
  v_order_status public.order_status;
  v_payment_status text;
  v_pay_tx_status text;
  v_payment_ref text;
  v_gateway_enabled boolean := true;
  v_gateway_provider text := 'External Gateway';
  v_item_count integer := 0;
  v_merchant_count integer := 0;
  v_merchant_idx integer := 0;
  v_wallet public.wallets%rowtype;
  v_clean_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

  v_buyer_id := auth.uid();
  if v_buyer_id is null then raise exception '请先登录后再下单'; end if;

  if v_clean_idem is not null then
    select jsonb_agg(jsonb_build_object(
      'order_id', id, 'order_number', order_number, 'merchant_id', merchant_id, 'total_myr', total_myr
    ))
    into v_existing_orders
    from public.orders
    where buyer_id = v_buyer_id and idempotency_key = v_clean_idem;

    if v_existing_orders is not null then
      select payment_ref into v_payment_ref
      from public.payment_transactions
      where buyer_id = v_buyer_id
      order by created_at desc
      limit 1;
      return jsonb_build_object(
        'success', true,
        'idempotent_replay', true,
        'orders', v_existing_orders,
        'payment_ref', v_payment_ref
      );
    end if;
  end if;

  select account_status into v_buyer_status from public.profiles where id = v_buyer_id;
  if v_buyer_status is distinct from 'active' then raise exception '当前账号状态不可下单'; end if;

  if p_shipping_snapshot is null or coalesce(p_shipping_snapshot->>'recipient_name', '') = '' then
    raise exception '请提供完整的马来西亚收货地址';
  end if;
  if coalesce(p_shipping_snapshot->>'postcode', '') !~ '^\d{5}$' then
    raise exception '马来西亚邮编必须为 5 位数字';
  end if;

  v_state := coalesce(p_shipping_snapshot->>'state', 'W.P. Kuala Lumpur');
  v_is_east := v_state in ('Sabah', 'Sarawak', 'W.P. Labuan');

  select id into v_cart_id from public.carts where buyer_id = v_buyer_id;
  if v_cart_id is null then raise exception '购物车不存在或为空'; end if;

  select count(*) into v_item_count from public.cart_items where cart_id = v_cart_id;
  if v_item_count = 0 then raise exception '购物车为空，无法创建订单'; end if;

  select coalesce(sum(coalesce(pv.price_myr, p.price_myr) * ci.quantity), 0), count(distinct p.merchant_id)
  into v_cart_total, v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
  where ci.cart_id = v_cart_id;

  if nullif(trim(coalesce(p_voucher_code, '')), '') is not null then
    select * into v_voucher
    from public.vouchers
    where upper(code) = upper(trim(p_voucher_code)) and is_active = true
    for update;

    if not found then raise exception '优惠码无效或已停用'; end if;
    if v_voucher.starts_at > now() then raise exception '该优惠券尚未开始生效'; end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at < now() then raise exception '该优惠券已过期'; end if;
    if v_voucher.usage_limit is not null and v_voucher.used_count >= v_voucher.usage_limit then raise exception '该优惠券已被领完'; end if;
    if v_cart_total < v_voucher.min_spend_myr then raise exception '未达到优惠券最低消费门槛 RM %', v_voucher.min_spend_myr; end if;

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
    v_voucher_id := v_voucher.id;
    v_voucher_code := upper(v_voucher.code);
    v_remaining_discount := v_total_discount;
  end if;

  select * into v_settings from public.platform_settings where id = 1;

  select name, west_base_myr, west_per_kg_myr, east_base_myr, east_per_kg_myr, free_threshold_myr
  into v_carrier_name, v_west_base, v_west_per_kg, v_east_base, v_east_per_kg, v_carrier_free_threshold
  from public.shipping_carriers
  where code = v_carrier_code and is_enabled = true;

  if v_carrier_name is null then
    v_carrier_code := 'poslaju';
    v_carrier_name := 'Pos Laju';
    v_west_base := coalesce(v_settings.west_my_shipping_fee_myr, 8.00);
    v_east_base := coalesce(v_settings.east_my_shipping_fee_myr, 15.00);
  end if;

  select is_enabled, provider_name
  into v_gateway_enabled, v_gateway_provider
  from public.payment_gateway_configs
  where code = coalesce(p_payment_method, 'fpx');

  if v_gateway_enabled = false then
    raise exception '该支付方式当前已被平台停用，请选择其他渠道';
  end if;
  v_gateway_provider := coalesce(v_gateway_provider, 'External Gateway');

  if p_payment_method = 'wallet' then
    v_order_status := 'paid';
    v_payment_status := 'paid';
    v_pay_tx_status := 'paid';
  elsif p_payment_method = 'cod' then
    v_order_status := 'processing';
    v_payment_status := 'cod_pending';
    v_pay_tx_status := 'pending';
  else
    v_order_status := 'pending';
    v_payment_status := 'unpaid';
    v_pay_tx_status := 'pending';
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
    v_order_weight_grams := 0;

    for v_item_rec in
      select
        ci.id as cart_item_id,
        ci.quantity,
        ci.variant_id,
        coalesce(nullif(ci.variant_label, ''), case when pv.id is not null then pv.option_name || ': ' || pv.option_value else '' end) as resolved_variant_label,
        p.id as product_id,
        p.name,
        p.status,
        coalesce(pv.price_myr, p.price_myr) as unit_price_myr,
        case when pv.id is not null then pv.stock_qty else p.stock_qty end as available_stock,
        coalesce(pv.weight_grams, p.weight_grams, 500) as item_weight_grams
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
      for update of p
    loop
      if v_item_rec.status <> 'active' then
        raise exception '商品“%”已下架，请先从购物车移除', v_item_rec.name;
      end if;
      if v_item_rec.available_stock < v_item_rec.quantity then
        raise exception '商品“%”库存不足（仅剩 % 件）', v_item_rec.name, v_item_rec.available_stock;
      end if;
      v_subtotal := v_subtotal + (v_item_rec.unit_price_myr * v_item_rec.quantity);
      v_order_weight_grams := v_order_weight_grams + (greatest(1, v_item_rec.item_weight_grams) * v_item_rec.quantity);
    end loop;

    v_free_threshold := coalesce(v_carrier_free_threshold, v_settings.free_shipping_threshold_myr, 69);
    v_extra_kg := greatest(0, ceil((greatest(0, v_order_weight_grams - 1000)) / 1000.0)::integer);

    if v_carrier_code = 'self_pickup' then
      v_shipping_fee := 0;
    elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
      v_shipping_fee := 0;
    elsif v_is_east then
      v_shipping_fee := round((v_east_base + (v_extra_kg * v_east_per_kg))::numeric, 2);
    else
      v_shipping_fee := round((v_west_base + (v_extra_kg * v_west_per_kg))::numeric, 2);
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
    v_grand_total := v_grand_total + v_total;
    v_order_number := 'MY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    insert into public.orders (
      order_number, buyer_id, merchant_id, agent_team_id, shipping_address_id,
      shipping_snapshot, payment_method, payment_status, order_status,
      subtotal_myr, shipping_fee_myr, discount_myr, voucher_code, total_myr,
      notes, idempotency_key, courier_code, courier_name, total_weight_grams
    )
    values (
      v_order_number, v_buyer_id, v_merchant_rec.merchant_id, v_merchant_rec.agent_team_id, p_address_id,
      p_shipping_snapshot, coalesce(p_payment_method, 'fpx'), v_payment_status, v_order_status,
      v_subtotal, v_shipping_fee, v_order_discount,
      v_voucher_code,
      v_total, coalesce(p_notes, ''), v_clean_idem,
      v_carrier_code, v_carrier_name, v_order_weight_grams
    )
    returning id into v_order_id;

    v_order_ids := array_append(v_order_ids, v_order_id);

    for v_item_rec in
      select
        ci.quantity,
        ci.variant_id,
        coalesce(nullif(ci.variant_label, ''), case when pv.id is not null then pv.option_name || ': ' || pv.option_value else '' end) as resolved_variant_label,
        p.id as product_id,
        p.name,
        coalesce(pv.price_myr, p.price_myr) as unit_price_myr
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
    loop
      insert into public.order_items (
        order_id, product_id, merchant_id, variant_id, variant_label, product_name_snapshot,
        unit_price_myr, quantity, line_total_myr
      )
      values (
        v_order_id, v_item_rec.product_id, v_merchant_rec.merchant_id,
        v_item_rec.variant_id, v_item_rec.resolved_variant_label,
        case when v_item_rec.resolved_variant_label <> '' then v_item_rec.name || ' [' || v_item_rec.resolved_variant_label || ']' else v_item_rec.name end,
        v_item_rec.unit_price_myr, v_item_rec.quantity, v_item_rec.unit_price_myr * v_item_rec.quantity
      );

      if v_item_rec.variant_id is not null then
        update public.product_variants
        set stock_qty = greatest(0, stock_qty - v_item_rec.quantity)
        where id = v_item_rec.variant_id;
      end if;

      update public.products
      set stock_qty = greatest(0, stock_qty - v_item_rec.quantity),
          actual_sold_count = actual_sold_count + v_item_rec.quantity,
          sold_count = actual_sold_count + v_item_rec.quantity
      where id = v_item_rec.product_id;
    end loop;

    perform public.sync_order_financial_record(v_order_id);

    v_created_orders := v_created_orders || jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'merchant_id', v_merchant_rec.merchant_id,
      'total_myr', v_total
    );
  end loop;

  if p_payment_method = 'wallet' then
    insert into public.wallets (user_id) values (v_buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_buyer_id for update;

    if v_wallet.balance_myr < v_grand_total then
      raise exception '钱包余额不足（当前 RM %，本单应付 RM %），请先充值或更换其他支付方式', v_wallet.balance_myr, v_grand_total;
    end if;

    update public.wallets
    set balance_myr = balance_myr - v_grand_total,
        total_spent_myr = total_spent_myr + v_grand_total
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      v_buyer_id, 'purchase', -v_grand_total, v_wallet.balance_myr, 'order',
      '钱包余额结账消费（共 ' || v_merchant_count || ' 笔订单）', v_buyer_id
    );
  end if;

  v_payment_ref := 'PAY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.payment_transactions (
    payment_ref, buyer_id, order_ids, payment_method, amount_myr, status, gateway_provider
  )
  values (
    v_payment_ref,
    v_buyer_id,
    v_order_ids,
    coalesce(p_payment_method, 'fpx'),
    v_grand_total,
    v_pay_tx_status,
    v_gateway_provider
  );

  if v_has_voucher and v_voucher_id is not null then
    update public.vouchers set used_count = used_count + 1 where id = v_voucher_id;
  end if;

  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders,
    'payment_ref', v_payment_ref,
    'payment_status', v_payment_status,
    'requires_payment_step', (p_payment_method not in ('wallet', 'cod'))
  );
end;
$$;

-- 5. 商品问答表 (product_questions)
create table if not exists public.product_questions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  asker_id uuid not null references public.profiles(id) on delete cascade,
  question text not null,
  answer text not null default '',
  answered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_questions_product on public.product_questions(product_id, created_at desc);

alter table public.product_questions enable row level security;

drop policy if exists "product_questions_select" on public.product_questions;
create policy "product_questions_select"
  on public.product_questions for select
  using (
    is_visible = true
    or asker_id = auth.uid()
    or merchant_id = public.get_my_merchant_id()
    or public.get_my_role() = 'super_admin'
  );

drop policy if exists "product_questions_insert" on public.product_questions;
create policy "product_questions_insert"
  on public.product_questions for insert
  with check (asker_id = auth.uid());

drop policy if exists "product_questions_reply_update" on public.product_questions;
create policy "product_questions_reply_update"
  on public.product_questions for update
  using (
    merchant_id = public.get_my_merchant_id()
    or public.get_my_role() = 'super_admin'
  );

-- 6. 店铺关注表 (store_followers)
alter table public.merchants
  add column if not exists follower_count integer not null default 0;

create table if not exists public.store_followers (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (merchant_id, buyer_id)
);

create index if not exists idx_store_followers_buyer on public.store_followers(buyer_id);

alter table public.store_followers enable row level security;

drop policy if exists "store_followers_select" on public.store_followers;
create policy "store_followers_select"
  on public.store_followers for select using (true);

drop policy if exists "store_followers_insert" on public.store_followers;
create policy "store_followers_insert"
  on public.store_followers for insert with check (buyer_id = auth.uid());

drop policy if exists "store_followers_delete" on public.store_followers;
create policy "store_followers_delete"
  on public.store_followers for delete using (buyer_id = auth.uid());

create or replace function public.sync_merchant_follower_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mid uuid := coalesce(new.merchant_id, old.merchant_id);
begin
  update public.merchants
  set follower_count = (select count(*)::integer from public.store_followers where merchant_id = v_mid)
  where id = v_mid;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_merchant_followers on public.store_followers;
create trigger trg_sync_merchant_followers
  after insert or delete on public.store_followers
  for each row execute function public.sync_merchant_follower_count();

-- 7. 商品评价增强：晒图/视频、买家追评、点赞有用、违规举报、防篡改保护
alter table public.product_reviews
  add column if not exists media_urls jsonb not null default '[]'::jsonb,
  add column if not exists follow_up_comment text not null default '',
  add column if not exists follow_up_at timestamptz,
  add column if not exists helpful_count integer not null default 0,
  add column if not exists report_count integer not null default 0,
  add column if not exists moderation_status text not null default 'approved' check (moderation_status in ('pending', 'approved', 'hidden'));

create table if not exists public.review_helpful_votes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.product_reviews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (review_id, user_id)
);

alter table public.review_helpful_votes enable row level security;

drop policy if exists "review_helpful_select" on public.review_helpful_votes;
create policy "review_helpful_select" on public.review_helpful_votes for select using (true);
drop policy if exists "review_helpful_insert" on public.review_helpful_votes;
create policy "review_helpful_insert" on public.review_helpful_votes for insert with check (user_id = auth.uid());
drop policy if exists "review_helpful_delete" on public.review_helpful_votes;
create policy "review_helpful_delete" on public.review_helpful_votes for delete using (user_id = auth.uid());

create or replace function public.sync_review_helpful_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rid uuid := coalesce(new.review_id, old.review_id);
begin
  perform set_config('app.allow_review_stats', 'true', true);
  update public.product_reviews
  set helpful_count = (select count(*)::integer from public.review_helpful_votes where review_id = v_rid)
  where id = v_rid;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_review_helpful on public.review_helpful_votes;
create trigger trg_sync_review_helpful
  after insert or delete on public.review_helpful_votes
  for each row execute function public.sync_review_helpful_count();

create table if not exists public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.product_reviews(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null default '广告或不当内容',
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (review_id, reporter_id)
);

alter table public.review_reports enable row level security;

drop policy if exists "review_reports_select" on public.review_reports;
create policy "review_reports_select"
  on public.review_reports for select
  using (reporter_id = auth.uid() or public.get_my_role() = 'super_admin');
drop policy if exists "review_reports_insert" on public.review_reports;
create policy "review_reports_insert"
  on public.review_reports for insert with check (reporter_id = auth.uid());
drop policy if exists "review_reports_admin_update" on public.review_reports;
create policy "review_reports_admin_update"
  on public.review_reports for update using (public.get_my_role() = 'super_admin');

create or replace function public.sync_review_report_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.allow_review_stats', 'true', true);
  update public.product_reviews
  set report_count = (select count(*)::integer from public.review_reports where review_id = new.review_id)
  where id = new.review_id;
  return new;
end;
$$;

drop trigger if exists trg_sync_review_reports on public.review_reports;
create trigger trg_sync_review_reports
  after insert on public.review_reports
  for each row execute function public.sync_review_report_count();

create or replace function public.protect_review_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.get_my_role()::text, '');
begin
  if current_setting('app.allow_review_stats', true) = 'true' or v_role = 'super_admin' then
    return new;
  end if;

  if new.helpful_count is distinct from old.helpful_count
     or new.report_count is distinct from old.report_count
     or new.moderation_status is distinct from old.moderation_status
     or new.is_visible is distinct from old.is_visible then
    raise exception '评价统计或审核状态仅限平台管理员及系统更新';
  end if;

  if v_role = 'merchant' then
    if new.rating is distinct from old.rating or new.comment is distinct from old.comment then
      raise exception '商家不可篡改买家的原始评分与评价正文';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_review_columns on public.product_reviews;
create trigger trg_protect_review_columns
  before update on public.product_reviews
  for each row execute function public.protect_review_privileged_columns();

-- 8. 商品浏览 / 加购统计与历史销量受控导入 RPC
create or replace function public.track_product_view(p_product_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.products
  set views_count = views_count + 1
  where id = p_product_id and status = 'active';
end;
$$;

grant execute on function public.track_product_view(uuid) to anon, authenticated;

create or replace function public.track_product_cart_add(p_product_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.products
  set cart_adds_count = cart_adds_count + 1
  where id = p_product_id and status = 'active';
end;
$$;

grant execute on function public.track_product_cart_add(uuid) to anon, authenticated;

create or replace function public.import_product_legacy_sales(
  p_product_id uuid,
  p_historical_count integer,
  p_source_note text default '外部店铺迁移历史销量基数'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(public.get_my_role()::text, '');
  v_prod public.products%rowtype;
  v_counter public.product_sales_counters%rowtype;
begin
  if p_historical_count is null or p_historical_count < 0 then
    raise exception '历史销量基数必须大于等于 0';
  end if;

  select * into v_prod from public.products where id = p_product_id;
  if not found then raise exception '商品不存在'; end if;

  if v_role = 'merchant' and v_prod.merchant_id <> public.get_my_merchant_id() then
    raise exception '仅可为自己店铺的商品导入历史销量展示基数';
  elsif v_role = 'agent_admin' and not exists (
    select 1 from public.merchants where id = v_prod.merchant_id and agent_team_id = public.get_my_agent_team_id()
  ) then
    raise exception '代理管理员仅可为旗下团队商家商品导入历史销量';
  elsif v_role not in ('super_admin', 'agent_admin', 'merchant') then
    raise exception '无权执行历史销量导入';
  end if;

  insert into public.product_sales_counters (
    product_id, display_sold_count, sales_display_mode, enable_sales_counter, updated_by
  )
  values (
    p_product_id, p_historical_count, 'simulation', true, v_uid
  )
  on conflict (product_id) do update
  set display_sold_count = excluded.display_sold_count,
      sales_display_mode = 'simulation',
      enable_sales_counter = true,
      updated_by = v_uid
  returning * into v_counter;

  insert into public.product_sales_counter_logs (
    product_id, changed_by, previous_display_count, new_display_count, note
  )
  values (
    p_product_id, v_uid, 0, p_historical_count,
    '历史销量基数安全导入（独立于真实订单）: ' || coalesce(trim(p_source_note), '')
  );

  return jsonb_build_object(
    'success', true,
    'product_id', p_product_id,
    'display_sold_count', v_counter.display_sold_count,
    'actual_sold_count', v_prod.actual_sold_count
  );
end;
$$;

grant execute on function public.import_product_legacy_sales(uuid, integer, text) to authenticated;

-- ============================================================================
-- Milestone B: 物流运费规则 + 售后退换/仲裁 + 站内通知中心 + 多方即时客服 + 商家批量发货
-- 增量非破坏迁移：保留既有表数据与 Milestone A 安全机制
-- ============================================================================

alter type public.order_status add value if not exists 'refunded';

-- 1. 物流承运商与计重运费规则表
create table if not exists public.shipping_carriers (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  is_enabled boolean not null default true,
  west_base_myr numeric(12,2) not null default 8.00 check (west_base_myr >= 0),
  west_per_kg_myr numeric(12,2) not null default 2.50 check (west_per_kg_myr >= 0),
  east_base_myr numeric(12,2) not null default 15.00 check (east_base_myr >= 0),
  east_per_kg_myr numeric(12,2) not null default 6.00 check (east_per_kg_myr >= 0),
  free_threshold_myr numeric(12,2) check (free_threshold_myr is null or free_threshold_myr >= 0),
  estimated_days text not null default '2-5 个工作日',
  tracking_url_template text not null default '',
  sort_order integer not null default 10,
  updated_at timestamptz not null default now()
);

alter table public.shipping_carriers enable row level security;

drop policy if exists "shipping_carriers_public_select" on public.shipping_carriers;
create policy "shipping_carriers_public_select"
  on public.shipping_carriers for select using (true);

drop policy if exists "shipping_carriers_admin_all" on public.shipping_carriers;
create policy "shipping_carriers_admin_all"
  on public.shipping_carriers for all
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

insert into public.shipping_carriers (
  code, name, is_enabled, west_base_myr, west_per_kg_myr, east_base_myr, east_per_kg_myr, estimated_days, tracking_url_template, sort_order
)
values
  ('spx', 'SPX Express', true, 6.00, 2.00, 14.00, 5.50, '1-3 个工作日', 'https://spx.com.my/track?{tracking}', 1),
  ('poslaju', 'Pos Laju', true, 8.00, 2.50, 15.00, 6.00, '2-4 个工作日', 'https://tracking.pos.com.my/postal-services/quick-access/?track-trace={tracking}', 2),
  ('jnt', 'J&T Express', true, 7.50, 2.20, 15.00, 5.80, '1-3 个工作日', 'https://www.jtexpress.my/tracking/{tracking}', 3),
  ('best_express', 'BEST Express', true, 7.00, 2.20, 14.50, 5.80, '2-4 个工作日', 'https://www.best-inc.my/track?bills={tracking}', 4),
  ('best_cargo', 'BEST Cargo', true, 18.00, 3.50, 32.00, 7.50, '3-6 个工作日', 'https://www.best-inc.my/track?bills={tracking}', 5),
  ('kex', 'KEX Express', true, 8.00, 2.50, 16.00, 6.00, '2-4 个工作日', 'https://my.kex-express.com/tracking?no={tracking}', 6),
  ('gdex', 'GDEX', true, 8.50, 2.80, 16.50, 6.50, '2-4 个工作日', 'https://www.gdexpress.com/malaysia/e-tracking/?consignment={tracking}', 7),
  ('citylink', 'City-Link Express', true, 8.00, 2.50, 15.50, 6.00, '2-4 个工作日', 'https://www.citylinkexpress.com/tracking-result/?track0={tracking}', 8),
  ('dhl', 'DHL eCommerce', true, 8.50, 2.80, 16.00, 6.20, '2-4 个工作日', 'https://ecommerceportal.dhl.com/track/?ref={tracking}', 9),
  ('ninjavan', 'Ninja Van MY', true, 7.50, 2.20, 15.00, 5.80, '2-4 个工作日', 'https://www.ninjavan.co/en-my/tracking?id={tracking}', 10),
  ('instant', 'ZeptoExpress / Instant', true, 12.00, 3.00, 25.00, 8.00, '当日/次日达', '', 11),
  ('self_pickup', 'Other / Self Pickup', true, 0.00, 0.00, 0.00, 0.00, '预约自提', '', 12)
on conflict (code) do nothing;

alter table public.orders
  add column if not exists courier_code text default 'poslaju',
  add column if not exists total_weight_grams integer not null default 500;

-- 2. 升级 place_order：支持按商品重量 + 东/西马区域 + 所选物流承运商计算运费
drop function if exists public.place_order(uuid, jsonb, text, text, text, text);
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

  select coalesce(sum(p.price_myr * ci.quantity), 0), count(distinct p.merchant_id)
  into v_cart_total, v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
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
      select ci.id as cart_item_id, ci.quantity, p.id as product_id, p.name, p.price_myr, p.stock_qty, p.status, coalesce(p.weight_grams, 500) as weight_grams
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
      for update of p
    loop
      if v_item_rec.status <> 'active' then
        raise exception '商品“%”已下架，请先从购物车移除', v_item_rec.name;
      end if;
      if v_item_rec.stock_qty < v_item_rec.quantity then
        raise exception '商品“%”库存不足（仅剩 % 件）', v_item_rec.name, v_item_rec.stock_qty;
      end if;
      v_subtotal := v_subtotal + (v_item_rec.price_myr * v_item_rec.quantity);
      v_order_weight_grams := v_order_weight_grams + (greatest(1, v_item_rec.weight_grams) * v_item_rec.quantity);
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
      select ci.quantity, p.id as product_id, p.name, p.price_myr
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
    loop
      insert into public.order_items (
        order_id, product_id, merchant_id, product_name_snapshot,
        unit_price_myr, quantity, line_total_myr
      )
      values (
        v_order_id, v_item_rec.product_id, v_merchant_rec.merchant_id, v_item_rec.name,
        v_item_rec.price_myr, v_item_rec.quantity, v_item_rec.price_myr * v_item_rec.quantity
      );

      update public.products
      set stock_qty = stock_qty - v_item_rec.quantity,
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

grant execute on function public.place_order(uuid, jsonb, text, text, text, text, text) to authenticated;

-- 3. 商家批量发货 RPC
create or replace function public.merchant_batch_ship_orders(p_shipments jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_count integer := 0;
begin
  if p_shipments is null or jsonb_typeof(p_shipments) <> 'array' or jsonb_array_length(p_shipments) = 0 then
    raise exception '请提供至少一条有效发货记录';
  end if;

  for v_item in select * from jsonb_array_elements(p_shipments)
  loop
    perform public.merchant_update_order_status(
      (v_item->>'order_id')::uuid,
      'shipped',
      nullif(trim(coalesce(v_item->>'courier_name', '')), ''),
      nullif(trim(coalesce(v_item->>'tracking_number', '')), '')
    );
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('success', true, 'shipped_count', v_count);
end;
$$;

grant execute on function public.merchant_batch_ship_orders(jsonb) to authenticated;

-- 4. 售后与维权仲裁表 (RMA / 退款 / 退货退款 / 换货)
create table if not exists public.after_sales_requests (
  id uuid primary key default gen_random_uuid(),
  rma_number text unique not null,
  order_id uuid not null references public.orders(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  agent_team_id uuid references public.agent_teams(id) on delete set null,
  request_type text not null check (request_type in ('refund_only', 'return_refund', 'exchange')),
  reason text not null,
  description text not null default '',
  evidence_urls jsonb not null default '[]'::jsonb,
  requested_amount_myr numeric(12,2) not null check (requested_amount_myr >= 0),
  approved_amount_myr numeric(12,2) not null default 0 check (approved_amount_myr >= 0),
  status text not null default 'pending_merchant' check (
    status in ('pending_merchant', 'approved_return', 'disputed_admin', 'resolved_refunded', 'resolved_exchanged', 'resolved_rejected', 'cancelled')
  ),
  merchant_note text not null default '',
  admin_note text not null default '',
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_after_sales_order on public.after_sales_requests(order_id);
create index if not exists idx_after_sales_buyer on public.after_sales_requests(buyer_id, created_at desc);
create index if not exists idx_after_sales_merchant on public.after_sales_requests(merchant_id, created_at desc);
create index if not exists idx_after_sales_status on public.after_sales_requests(status, created_at desc);

drop trigger if exists trg_after_sales_updated_at on public.after_sales_requests;
create trigger trg_after_sales_updated_at
  before update on public.after_sales_requests
  for each row execute function public.set_updated_at();

alter table public.after_sales_requests enable row level security;

drop policy if exists "after_sales_select_scoped" on public.after_sales_requests;
create policy "after_sales_select_scoped"
  on public.after_sales_requests for select
  using (
    buyer_id = auth.uid()
    or public.get_my_role() = 'super_admin'
    or merchant_id in (select id from public.merchants where owner_id = auth.uid())
    or (public.get_my_role() = 'agent_admin' and agent_team_id = public.get_my_agent_team_id())
  );

-- 内部原子退款辅助函数（仅限 SECURITY DEFINER RPC 调用）
create or replace function public.execute_after_sales_refund(
  p_order_id uuid,
  p_refund_amount numeric,
  p_rma_number text,
  p_actor_id uuid,
  p_allow_settled_override boolean default false
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_fin_id uuid := null;
  v_fin_status text := null;
  v_fin_net numeric(12,2) := 0;
  v_wallet public.wallets%rowtype;
  v_amount numeric(12,2);
  v_merch_owner_id uuid;
  v_merch_wallet public.wallets%rowtype;
begin
  perform set_config('app.allow_order_mutation', 'true', true);

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '关联订单不存在'; end if;

  if v_order.payment_status <> 'paid' then
    raise exception '该订单尚未完成实付入账（状态：%），无法退回资金至钱包', v_order.payment_status;
  end if;

  v_amount := least(round(coalesce(p_refund_amount, v_order.total_myr)::numeric, 2), v_order.total_myr);
  if v_amount <= 0 then
    raise exception '退款金额必须大于 RM 0.00';
  end if;

  select id, settlement_status, merchant_net_myr
  into v_fin_id, v_fin_status, v_fin_net
  from public.order_financials
  where order_id = v_order.id
  for update;

  if v_fin_id is not null and v_fin_status = 'settled' then
    if not p_allow_settled_override then
      raise exception '该订单已完成商家结算打款，请联系网站管理员发起仲裁扣回退款';
    end if;

    select owner_id into v_merch_owner_id from public.merchants where id = v_order.merchant_id;
    if v_merch_owner_id is not null then
      insert into public.wallets (user_id) values (v_merch_owner_id) on conflict (user_id) do nothing;
      select * into v_merch_wallet from public.wallets where user_id = v_merch_owner_id for update;
      if v_merch_wallet.balance_myr >= v_fin_net then
        update public.wallets
        set balance_myr = balance_myr - v_fin_net
        where id = v_merch_wallet.id
        returning * into v_merch_wallet;

        insert into public.wallet_transactions (
          user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
        )
        values (
          v_merch_owner_id, 'admin_debit', -v_fin_net, v_merch_wallet.balance_myr, 'after_sales', v_order.id,
          '售后仲裁退款冲销已结算货款 (' || p_rma_number || ')', p_actor_id
        );
      end if;
    end if;
  end if;

  insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;

  update public.wallets
  set balance_myr = balance_myr + v_amount
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_order.buyer_id, 'refund', v_amount, v_wallet.balance_myr, 'after_sales', v_order.id,
    '售后退款入账 (' || p_rma_number || ' · 订单 ' || v_order.order_number || ')', p_actor_id
  );

  update public.orders
  set order_status = 'refunded',
      payment_status = 'refunded'
  where id = v_order.id;

  if v_fin_id is not null then
    update public.order_financials
    set settlement_status = 'reversed',
        updated_at = now()
    where id = v_fin_id;
  end if;

  return v_amount;
end;
$$;

create or replace function public.submit_after_sales_request(
  p_order_id uuid,
  p_request_type text,
  p_reason text,
  p_description text default '',
  p_requested_amount_myr numeric default null,
  p_evidence_urls jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_existing uuid;
  v_rma text;
  v_req_amt numeric(12,2);
  v_row public.after_sales_requests%rowtype;
begin
  if v_uid is null then raise exception '请先登录后再申请售后'; end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.buyer_id <> v_uid then
    raise exception '无权对该订单发起售后申请';
  end if;

  if v_order.order_status not in ('paid', 'processing', 'shipped', 'delivered') then
    raise exception '当前订单状态（%）不可申请售后', v_order.order_status;
  end if;

  select id into v_existing
  from public.after_sales_requests
  where order_id = p_order_id
    and status in ('pending_merchant', 'approved_return', 'disputed_admin')
  limit 1;
  if found then
    raise exception '该订单已有进行中的售后申请，请等待处理完成';
  end if;

  v_req_amt := least(coalesce(p_requested_amount_myr, v_order.total_myr), v_order.total_myr);
  if p_request_type <> 'exchange' and v_req_amt <= 0 then
    raise exception '申请退款金额必须大于 0';
  end if;

  v_rma := 'RMA-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.after_sales_requests (
    rma_number, order_id, buyer_id, merchant_id, agent_team_id,
    request_type, reason, description, evidence_urls, requested_amount_myr
  )
  values (
    v_rma, v_order.id, v_uid, v_order.merchant_id, v_order.agent_team_id,
    p_request_type, trim(p_reason), coalesce(trim(p_description), ''),
    coalesce(p_evidence_urls, '[]'::jsonb), case when p_request_type = 'exchange' then 0 else v_req_amt end
  )
  returning * into v_row;

  return jsonb_build_object('success', true, 'id', v_row.id, 'rma_number', v_row.rma_number, 'status', v_row.status);
end;
$$;

grant execute on function public.submit_after_sales_request(uuid, text, text, text, numeric, jsonb) to authenticated;

create or replace function public.merchant_review_after_sales(
  p_request_id uuid,
  p_decision text,
  p_note text default '',
  p_approved_amount_myr numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.after_sales_requests%rowtype;
  v_is_owner boolean;
  v_refunded numeric(12,2) := 0;
  v_next_status text;
begin
  select * into v_req from public.after_sales_requests where id = p_request_id for update;
  if not found then raise exception '售后申请不存在'; end if;

  select exists(
    select 1 from public.merchants where id = v_req.merchant_id and owner_id = v_uid
  ) into v_is_owner;
  if not v_is_owner then
    raise exception '无权处理其他商家的售后申请';
  end if;

  if v_req.status not in ('pending_merchant', 'approved_return') then
    raise exception '当前售后状态不可操作';
  end if;

  if p_decision = 'approve_return' then
    v_next_status := 'approved_return';
  elsif p_decision = 'approve_exchange' then
    v_next_status := 'resolved_exchanged';
  elsif p_decision = 'approve_refund' then
    v_refunded := public.execute_after_sales_refund(
      v_req.order_id,
      coalesce(p_approved_amount_myr, v_req.requested_amount_myr),
      v_req.rma_number,
      v_uid,
      false
    );
    v_next_status := 'resolved_refunded';
  elsif p_decision = 'reject' then
    v_next_status := 'resolved_rejected';
  else
    raise exception '不支持的审核决定: %', p_decision;
  end if;

  update public.after_sales_requests
  set status = v_next_status,
      approved_amount_myr = case when v_next_status = 'resolved_refunded' then v_refunded else approved_amount_myr end,
      merchant_note = coalesce(trim(p_note), ''),
      reviewed_by = v_uid
  where id = v_req.id;

  return jsonb_build_object('success', true, 'status', v_next_status, 'refunded_myr', v_refunded);
end;
$$;

grant execute on function public.merchant_review_after_sales(uuid, text, text, numeric) to authenticated;

create or replace function public.buyer_escalate_after_sales(
  p_request_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.after_sales_requests%rowtype;
begin
  select * into v_req from public.after_sales_requests where id = p_request_id for update;
  if not found or v_req.buyer_id <> v_uid then raise exception '售后申请不存在或无权操作'; end if;

  if v_req.status not in ('pending_merchant', 'approved_return', 'resolved_rejected') then
    raise exception '当前售后状态不可申请平台仲裁';
  end if;

  update public.after_sales_requests
  set status = 'disputed_admin',
      description = case when nullif(trim(p_note), '') is not null then description || E'\n[买家申诉] ' || trim(p_note) else description end
  where id = v_req.id;

  return jsonb_build_object('success', true, 'status', 'disputed_admin');
end;
$$;

grant execute on function public.buyer_escalate_after_sales(uuid, text) to authenticated;

create or replace function public.buyer_cancel_after_sales(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.after_sales_requests%rowtype;
begin
  select * into v_req from public.after_sales_requests where id = p_request_id for update;
  if not found or v_req.buyer_id <> v_uid then raise exception '售后申请不存在或无权操作'; end if;
  if v_req.status not in ('pending_merchant', 'approved_return', 'disputed_admin') then
    raise exception '该售后单已完结，无法撤销';
  end if;

  update public.after_sales_requests set status = 'cancelled' where id = v_req.id;
  return jsonb_build_object('success', true, 'status', 'cancelled');
end;
$$;

grant execute on function public.buyer_cancel_after_sales(uuid) to authenticated;

create or replace function public.admin_resolve_after_sales(
  p_request_id uuid,
  p_decision text,
  p_note text default '',
  p_refund_amount_myr numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.after_sales_requests%rowtype;
  v_refunded numeric(12,2) := 0;
  v_next_status text;
begin
  if public.get_my_role() <> 'super_admin' then
    raise exception '仅网站超级管理员可执行平台仲裁退款';
  end if;

  select * into v_req from public.after_sales_requests where id = p_request_id for update;
  if not found then raise exception '售后申请不存在'; end if;
  if v_req.status in ('resolved_refunded', 'cancelled') then
    raise exception '该售后单已完成退款或已撤销';
  end if;

  if p_decision = 'approve_refund' then
    v_refunded := public.execute_after_sales_refund(
      v_req.order_id,
      coalesce(p_refund_amount_myr, v_req.requested_amount_myr),
      v_req.rma_number,
      v_uid,
      true
    );
    v_next_status := 'resolved_refunded';
  elsif p_decision = 'approve_exchange' then
    v_next_status := 'resolved_exchanged';
  elsif p_decision = 'reject' then
    v_next_status := 'resolved_rejected';
  else
    raise exception '无效仲裁操作: %', p_decision;
  end if;

  update public.after_sales_requests
  set status = v_next_status,
      approved_amount_myr = case when v_next_status = 'resolved_refunded' then v_refunded else approved_amount_myr end,
      admin_note = coalesce(trim(p_note), ''),
      reviewed_by = v_uid
  where id = v_req.id;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_uid,
    'after_sales_arbitration',
    'after_sales_requests',
    v_req.id::text,
    '售后仲裁 (' || p_decision || ') · ' || v_req.rma_number,
    jsonb_build_object('rma', v_req.rma_number, 'decision', p_decision, 'refunded_myr', v_refunded, 'note', p_note)
  );

  return jsonb_build_object('success', true, 'status', v_next_status, 'refunded_myr', v_refunded);
end;
$$;

grant execute on function public.admin_resolve_after_sales(uuid, text, text, numeric) to authenticated;

-- 5. 站内消息与公告通知系统 (notifications)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'system' check (category in ('order', 'payment', 'after_sales', 'wallet', 'announcement', 'support', 'system')),
  title text not null,
  body text not null,
  link_url text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient on public.notifications(recipient_id, is_read, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select using (recipient_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own"
  on public.notifications for delete using (recipient_id = auth.uid());

create or replace function public.create_notification(
  p_recipient_id uuid,
  p_category text,
  p_title text,
  p_body text,
  p_link_url text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_recipient_id is null then return; end if;
  insert into public.notifications (recipient_id, category, title, body, link_url)
  values (p_recipient_id, coalesce(p_category, 'system'), p_title, p_body, coalesce(p_link_url, ''));
end;
$$;

create or replace function public.admin_broadcast_notification(
  p_target_role text,
  p_title text,
  p_body text,
  p_link_url text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if public.get_my_role() <> 'super_admin' then
    raise exception '仅超级管理员可发送全站系统公告';
  end if;

  insert into public.notifications (recipient_id, category, title, body, link_url)
  select p.id, 'announcement', trim(p_title), trim(p_body), coalesce(p_link_url, '')
  from public.profiles p
  where p.account_status = 'active'
    and (p_target_role = 'all' or p.role::text = p_target_role);

  get diagnostics v_count = row_count;
  return jsonb_build_object('success', true, 'sent_count', v_count);
end;
$$;

grant execute on function public.admin_broadcast_notification(text, text, text, text) to authenticated;

create or replace function public.agent_broadcast_team_notification(
  p_title text,
  p_body text,
  p_link_url text default '/merchant/notifications'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
  v_count integer := 0;
begin
  if public.get_my_role() <> 'agent_admin' then
    raise exception '仅代理管理员可向旗下团队商家发布通知';
  end if;
  v_team_id := public.get_my_agent_team_id();
  if v_team_id is null then
    raise exception '未关联有效代理团队';
  end if;

  insert into public.notifications (recipient_id, category, title, body, link_url)
  select m.owner_id, 'announcement', trim(p_title), trim(p_body), coalesce(p_link_url, '')
  from public.merchants m
  where m.agent_team_id = v_team_id and m.owner_id is not null;

  get diagnostics v_count = row_count;
  return jsonb_build_object('success', true, 'sent_count', v_count);
end;
$$;

grant execute on function public.agent_broadcast_team_notification(text, text, text) to authenticated;

-- 触发器：订单事件 & 售后事件自动通知买家与商家
create or replace function public.notify_on_order_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merch_owner uuid;
begin
  select owner_id into v_merch_owner from public.merchants where id = new.merchant_id;

  if tg_op = 'INSERT' then
    perform public.create_notification(
      new.buyer_id, 'order',
      '订单已创建：' || new.order_number,
      '订单总额 RM ' || new.total_myr || '，当前状态：' || new.order_status,
      '/buyer/orders/' || new.id
    );
    perform public.create_notification(
      v_merch_owner, 'order',
      '收到新订单：' || new.order_number,
      '实付 RM ' || new.total_myr || '，请及时关注付款与备货安排。',
      '/merchant/orders'
    );
  elsif tg_op = 'UPDATE' and old.order_status is distinct from new.order_status then
    if new.order_status = 'paid' then
      perform public.create_notification(
        v_merch_owner, 'payment',
        '订单已付款可发货：' || new.order_number,
        '买家已完成货款支付，请尽快安排打包发货。',
        '/merchant/orders'
      );
    elsif new.order_status = 'shipped' then
      perform public.create_notification(
        new.buyer_id, 'order',
        '包裹已发出：' || new.order_number,
        '承运商：' || coalesce(new.courier_name, '-') || ' · 运单号：' || coalesce(new.tracking_number, '-'),
        '/buyer/orders/' || new.id
      );
    elsif new.order_status = 'delivered' then
      perform public.create_notification(
        v_merch_owner, 'order',
        '买家已确认收货：' || new.order_number,
        '订单已签收完成，结算款项已按分账规则入账/待结算。',
        '/merchant/wallet'
      );
    elsif new.order_status in ('cancelled', 'refunded') then
      perform public.create_notification(
        new.buyer_id, 'order',
        '订单状态更新：' || new.order_number,
        '订单已变更为 ' || new.order_status,
        '/buyer/orders/' || new.id
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_order_event on public.orders;
create trigger trg_notify_order_event
  after insert or update on public.orders
  for each row execute function public.notify_on_order_event();

create or replace function public.notify_on_after_sales_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merch_owner uuid;
begin
  select owner_id into v_merch_owner from public.merchants where id = new.merchant_id;

  if tg_op = 'INSERT' then
    perform public.create_notification(
      v_merch_owner, 'after_sales',
      '新售后申请：' || new.rma_number,
      '申请类型：' || new.request_type || ' · 原因：' || new.reason,
      '/merchant/after-sales'
    );
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    perform public.create_notification(
      new.buyer_id, 'after_sales',
      '售后进度更新：' || new.rma_number,
      '最新状态：' || new.status,
      '/buyer/after-sales'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_after_sales_event on public.after_sales_requests;
create trigger trg_notify_after_sales_event
  after insert or update on public.after_sales_requests
  for each row execute function public.notify_on_after_sales_event();

-- 6. 升级客服聊天系统支持四方会话：买家-平台 / 买家-商家 / 商家-代理 / 代理-平台 + 图片附件
alter table public.support_conversations
  add column if not exists conversation_type text not null default 'buyer_admin' check (conversation_type in ('buyer_admin', 'buyer_merchant', 'merchant_agent', 'agent_admin')),
  add column if not exists merchant_id uuid references public.merchants(id) on delete cascade,
  add column if not exists agent_team_id uuid references public.agent_teams(id) on delete cascade,
  add column if not exists initiator_id uuid references public.profiles(id) on delete cascade;

update public.support_conversations
set initiator_id = buyer_id
where initiator_id is null;

create index if not exists idx_support_conv_type on public.support_conversations(conversation_type, last_message_at desc);
create index if not exists idx_support_conv_merchant on public.support_conversations(merchant_id, last_message_at desc);
create index if not exists idx_support_conv_agent_team on public.support_conversations(agent_team_id, last_message_at desc);

alter table public.support_messages
  add column if not exists attachment_url text;

-- 放宽 support_messages 角色校验并允许任何参与方发送消息
alter table public.support_messages
  drop constraint if exists support_messages_sender_role_check;
alter table public.support_messages
  add constraint support_messages_sender_role_check
  check (sender_role in ('buyer', 'merchant', 'agent_admin', 'super_admin'));

create or replace function public.sync_support_conversation_initiator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.initiator_id is null then
    new.initiator_id := coalesce(auth.uid(), new.buyer_id);
  end if;
  if new.buyer_id is null then
    new.buyer_id := new.initiator_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_support_conv_initiator on public.support_conversations;
create trigger trg_sync_support_conv_initiator
  before insert on public.support_conversations
  for each row execute function public.sync_support_conversation_initiator();

create or replace function public.support_message_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select role::text into v_role from public.profiles where id = auth.uid();
  new.sender_role := coalesce(v_role, 'buyer');
  if new.sender_id is null then
    new.sender_id := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists support_messages_role_trg on public.support_messages;
create trigger support_messages_role_trg
  before insert on public.support_messages
  for each row execute function public.support_message_before_insert();

create or replace function public.can_access_support_conversation(p_conv_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.support_conversations c
    where c.id = p_conv_id
      and (
        c.buyer_id = auth.uid()
        or c.initiator_id = auth.uid()
        or public.get_my_role() = 'super_admin'
        or (
          c.merchant_id is not null
          and c.merchant_id in (select id from public.merchants where owner_id = auth.uid())
        )
        or (
          public.get_my_role() = 'agent_admin'
          and c.agent_team_id is not null
          and c.agent_team_id = public.get_my_agent_team_id()
        )
      )
  );
$$;

drop policy if exists "support_conversations_buyer_select" on public.support_conversations;
drop policy if exists "support_conversations_admin_select" on public.support_conversations;
drop policy if exists "support_conversations_buyer_insert" on public.support_conversations;
drop policy if exists "support_conversations_admin_update" on public.support_conversations;

create policy "support_conversations_scoped_select"
  on public.support_conversations for select
  using (
    buyer_id = auth.uid()
    or initiator_id = auth.uid()
    or public.get_my_role() = 'super_admin'
    or (merchant_id is not null and merchant_id in (select id from public.merchants where owner_id = auth.uid()))
    or (public.get_my_role() = 'agent_admin' and agent_team_id = public.get_my_agent_team_id())
  );

create policy "support_conversations_authenticated_insert"
  on public.support_conversations for insert
  with check (
    auth.uid() is not null
    and coalesce(initiator_id, buyer_id, auth.uid()) = auth.uid()
  );

create policy "support_conversations_scoped_update"
  on public.support_conversations for update
  using (public.can_access_support_conversation(id))
  with check (public.can_access_support_conversation(id));

drop policy if exists "support_messages_scoped_select" on public.support_messages;
drop policy if exists "support_messages_scoped_insert" on public.support_messages;
drop policy if exists "support_messages_scoped_update" on public.support_messages;

create policy "support_messages_participant_select"
  on public.support_messages for select
  using (public.can_access_support_conversation(conversation_id));

create policy "support_messages_participant_insert"
  on public.support_messages for insert
  with check (
    sender_id = auth.uid()
    and public.can_access_support_conversation(conversation_id)
  );

create policy "support_messages_participant_update"
  on public.support_messages for update
  using (public.can_access_support_conversation(conversation_id));

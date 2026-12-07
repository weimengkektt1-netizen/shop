-- ============================================================================
-- Milestone D: 营销促销/限时闪购 + 定向优惠券(商家/团队/免邮/首单) + 会员等级积分
--            + 扩展CMS品牌SEO与注册开关 + 登录记录 + 账户密码安全与注销
-- ============================================================================

-- 1. 营销活动与限时闪购表 (promotions & promotion_items)
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  promo_type text not null default 'flash_sale' check (promo_type in ('flash_sale', 'discount', 'bundle')),
  scope_type text not null default 'platform' check (scope_type in ('platform', 'agent_team', 'merchant')),
  merchant_id uuid references public.merchants(id) on delete cascade,
  agent_team_id uuid references public.agent_teams(id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '7 days'),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.promotion_items (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  promo_price_myr numeric(12,2) not null check (promo_price_myr >= 0),
  stock_limit integer check (stock_limit is null or stock_limit > 0),
  created_at timestamptz not null default now(),
  unique (promotion_id, product_id)
);

alter table public.promotions enable row level security;
alter table public.promotion_items enable row level security;

drop policy if exists "promotions_public_select" on public.promotions;
create policy "promotions_public_select"
  on public.promotions for select using (true);

drop policy if exists "promotions_scoped_write" on public.promotions;
create policy "promotions_scoped_write"
  on public.promotions for all
  using (
    public.get_my_role() = 'super_admin'
    or (public.get_my_role() = 'agent_admin' and scope_type = 'agent_team' and agent_team_id = public.get_my_agent_team_id())
    or (public.get_my_role() = 'merchant' and scope_type = 'merchant' and merchant_id = public.get_my_merchant_id())
  )
  with check (
    public.get_my_role() = 'super_admin'
    or (public.get_my_role() = 'agent_admin' and scope_type = 'agent_team' and agent_team_id = public.get_my_agent_team_id())
    or (public.get_my_role() = 'merchant' and scope_type = 'merchant' and merchant_id = public.get_my_merchant_id())
  );

drop policy if exists "promotion_items_public_select" on public.promotion_items;
create policy "promotion_items_public_select"
  on public.promotion_items for select using (true);

drop policy if exists "promotion_items_scoped_write" on public.promotion_items;
create policy "promotion_items_scoped_write"
  on public.promotion_items for all
  using (
    public.get_my_role() = 'super_admin'
    or exists (
      select 1 from public.promotions pr
      where pr.id = promotion_id
        and (
          (public.get_my_role() = 'agent_admin' and pr.scope_type = 'agent_team' and pr.agent_team_id = public.get_my_agent_team_id())
          or (public.get_my_role() = 'merchant' and pr.scope_type = 'merchant' and pr.merchant_id = public.get_my_merchant_id())
        )
    )
  )
  with check (
    public.get_my_role() = 'super_admin'
    or exists (
      select 1 from public.promotions pr
      join public.products pd on pd.id = product_id
      where pr.id = promotion_id
        and (
          (public.get_my_role() = 'agent_admin' and pr.scope_type = 'agent_team' and pr.agent_team_id = public.get_my_agent_team_id())
          or (public.get_my_role() = 'merchant' and pr.scope_type = 'merchant' and pr.merchant_id = public.get_my_merchant_id() and pd.merchant_id = public.get_my_merchant_id())
        )
    )
  );

-- 2. 定向优惠券扩展 (商家专属 / 代理团队 / 免运费 / 首单专属)
alter table public.vouchers
  drop constraint if exists vouchers_discount_value_check,
  add column if not exists scope_type text not null default 'platform' check (scope_type in ('platform', 'agent_team', 'merchant')),
  add column if not exists merchant_id uuid references public.merchants(id) on delete cascade,
  add column if not exists agent_team_id uuid references public.agent_teams(id) on delete cascade,
  add column if not exists voucher_category text not null default 'discount' check (voucher_category in ('discount', 'free_shipping', 'first_order'));

alter table public.vouchers
  add constraint vouchers_discount_value_check check (discount_value >= 0);

drop policy if exists "vouchers_admin_manage" on public.vouchers;
drop policy if exists "vouchers_scoped_manage" on public.vouchers;
create policy "vouchers_scoped_manage"
  on public.vouchers for all
  using (
    public.get_my_role() = 'super_admin'
    or (public.get_my_role() = 'agent_admin' and scope_type = 'agent_team' and agent_team_id = public.get_my_agent_team_id())
    or (public.get_my_role() = 'merchant' and scope_type = 'merchant' and merchant_id = public.get_my_merchant_id())
  )
  with check (
    public.get_my_role() = 'super_admin'
    or (public.get_my_role() = 'agent_admin' and scope_type = 'agent_team' and agent_team_id = public.get_my_agent_team_id())
    or (public.get_my_role() = 'merchant' and scope_type = 'merchant' and merchant_id = public.get_my_merchant_id())
  );

-- 3. 升级 place_order：支持限时闪购活动价 + 定向优惠券(店铺/团队/免邮/首单校验)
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
  v_voucher_scope text := 'platform';
  v_voucher_cat text := 'discount';
  v_voucher_merchant_id uuid := null;
  v_voucher_team_id uuid := null;
  v_has_voucher boolean := false;
  v_eligible_total numeric(12,2) := 0;
  v_total_discount numeric(12,2) := 0;
  v_remaining_discount numeric(12,2) := 0;
  v_order_discount numeric(12,2) := 0;
  v_prev_order_count integer := 0;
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
  v_is_voucher_scoped_merchant boolean := false;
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

  select count(distinct p.merchant_id) into v_merchant_count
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

    v_voucher_scope := coalesce(v_voucher.scope_type, 'platform');
    v_voucher_cat := coalesce(v_voucher.voucher_category, 'discount');
    v_voucher_merchant_id := v_voucher.merchant_id;
    v_voucher_team_id := v_voucher.agent_team_id;

    if v_voucher_cat = 'first_order' then
      select count(*) into v_prev_order_count
      from public.orders
      where buyer_id = v_buyer_id and order_status <> 'cancelled';
      if v_prev_order_count > 0 then
        raise exception '该优惠券仅限首次下单买家使用';
      end if;
    end if;

    select coalesce(sum(
      least(
        coalesce(pv.price_myr, p.price_myr),
        coalesce((
          select min(pi.promo_price_myr)
          from public.promotion_items pi
          join public.promotions pr on pr.id = pi.promotion_id
          where pi.product_id = p.id
            and pr.is_active = true
            and now() between pr.starts_at and pr.ends_at
        ), coalesce(pv.price_myr, p.price_myr))
      ) * ci.quantity
    ), 0)
    into v_eligible_total
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    join public.merchants m on m.id = p.merchant_id
    left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
    where ci.cart_id = v_cart_id
      and (
        v_voucher_scope = 'platform'
        or (v_voucher_scope = 'merchant' and p.merchant_id = v_voucher_merchant_id)
        or (v_voucher_scope = 'agent_team' and m.agent_team_id = v_voucher_team_id)
      );

    if v_eligible_total <= 0 then
      raise exception '当前购物车商品不适用该定向优惠券';
    end if;
    if v_eligible_total < v_voucher.min_spend_myr then
      raise exception '未达到优惠券最低消费门槛 RM %', v_voucher.min_spend_myr;
    end if;

    if v_voucher_cat <> 'free_shipping' then
      if v_voucher.discount_type = 'fixed' then
        v_total_discount := least(v_voucher.discount_value, v_eligible_total);
      else
        v_total_discount := round((v_eligible_total * v_voucher.discount_value / 100.0)::numeric, 2);
        if v_voucher.max_discount_myr is not null then
          v_total_discount := least(v_total_discount, v_voucher.max_discount_myr);
        end if;
        v_total_discount := least(v_total_discount, v_eligible_total);
      end if;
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
        least(
          coalesce(pv.price_myr, p.price_myr),
          coalesce((
            select min(pi.promo_price_myr)
            from public.promotion_items pi
            join public.promotions pr on pr.id = pi.promotion_id
            where pi.product_id = p.id
              and pr.is_active = true
              and now() between pr.starts_at and pr.ends_at
          ), coalesce(pv.price_myr, p.price_myr))
        ) as unit_price_myr,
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

    v_is_voucher_scoped_merchant := v_has_voucher and (
      v_voucher_scope = 'platform'
      or (v_voucher_scope = 'merchant' and v_merchant_rec.merchant_id = v_voucher_merchant_id)
      or (v_voucher_scope = 'agent_team' and v_merchant_rec.agent_team_id = v_voucher_team_id)
    );

    v_free_threshold := coalesce(v_carrier_free_threshold, v_settings.free_shipping_threshold_myr, 69);
    v_extra_kg := greatest(0, ceil((greatest(0, v_order_weight_grams - 1000)) / 1000.0)::integer);

    if v_carrier_code = 'self_pickup' then
      v_shipping_fee := 0;
    elsif v_is_voucher_scoped_merchant and v_voucher_cat = 'free_shipping' then
      v_shipping_fee := 0;
    elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
      v_shipping_fee := 0;
    elsif v_is_east then
      v_shipping_fee := round((v_east_base + (v_extra_kg * v_east_per_kg))::numeric, 2);
    else
      v_shipping_fee := round((v_west_base + (v_extra_kg * v_west_per_kg))::numeric, 2);
    end if;

    v_order_discount := 0;
    if v_is_voucher_scoped_merchant and v_eligible_total > 0 and v_total_discount > 0 then
      if v_merchant_idx = v_merchant_count then
        v_order_discount := least(v_remaining_discount, v_subtotal);
      else
        v_order_discount := least(round((v_total_discount * (v_subtotal / v_eligible_total))::numeric, 2), v_subtotal);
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
      case when v_is_voucher_scoped_merchant then v_voucher_code else null end,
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
        least(
          coalesce(pv.price_myr, p.price_myr),
          coalesce((
            select min(pi.promo_price_myr)
            from public.promotion_items pi
            join public.promotions pr on pr.id = pi.promotion_id
            where pi.product_id = p.id
              and pr.is_active = true
              and now() between pr.starts_at and pr.ends_at
          ), coalesce(pv.price_myr, p.price_myr))
        ) as unit_price_myr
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

-- 4. 会员等级与积分中心 (loyalty_accounts & loyalty_transactions)
create table if not exists public.loyalty_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  tier text not null default 'bronze' check (tier in ('bronze', 'silver', 'gold', 'platinum')),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  points_delta integer not null,
  balance_after integer not null,
  reason text not null,
  reference_id text default '',
  created_at timestamptz not null default now()
);

alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;

drop policy if exists "loyalty_accounts_select_own" on public.loyalty_accounts;
create policy "loyalty_accounts_select_own"
  on public.loyalty_accounts for select
  using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

drop policy if exists "loyalty_transactions_select_own" on public.loyalty_transactions;
create policy "loyalty_transactions_select_own"
  on public.loyalty_transactions for select
  using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

create or replace function public.compute_loyalty_tier(p_lifetime integer)
returns text
language sql
immutable
as $$
  select case
    when p_lifetime >= 5000 then 'platinum'
    when p_lifetime >= 1500 then 'gold'
    when p_lifetime >= 300 then 'silver'
    else 'bronze'
  end;
$$;

create or replace function public.award_loyalty_on_delivery()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer;
  v_acc public.loyalty_accounts%rowtype;
begin
  if new.order_status = 'delivered' and old.order_status is distinct from 'delivered' and new.payment_status = 'paid' then
    v_points := greatest(1, floor(new.total_myr)::integer);
    insert into public.loyalty_accounts (user_id) values (new.buyer_id) on conflict (user_id) do nothing;
    select * into v_acc from public.loyalty_accounts where user_id = new.buyer_id for update;

    update public.loyalty_accounts
    set points_balance = points_balance + v_points,
        lifetime_points = lifetime_points + v_points,
        tier = public.compute_loyalty_tier(lifetime_points + v_points),
        updated_at = now()
    where user_id = new.buyer_id
    returning * into v_acc;

    insert into public.loyalty_transactions (user_id, points_delta, balance_after, reason, reference_id)
    values (new.buyer_id, v_points, v_acc.points_balance, '订单确认收货奖励积分 · ' || new.order_number, new.id::text);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_award_loyalty_delivery on public.orders;
create trigger trg_award_loyalty_delivery
  after update on public.orders
  for each row execute function public.award_loyalty_on_delivery();

create or replace function public.redeem_loyalty_points(p_points integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_acc public.loyalty_accounts%rowtype;
  v_wallet public.wallets%rowtype;
  v_credit numeric(12,2);
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if p_points is null or p_points < 100 or (p_points % 100) <> 0 then
    raise exception '每次兑换须为 100 积分的整数倍（100 积分 = RM 1.00 钱包余额）';
  end if;

  insert into public.loyalty_accounts (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_acc from public.loyalty_accounts where user_id = v_uid for update;
  if v_acc.points_balance < p_points then
    raise exception '当前可用积分仅 % 点，不足兑换 % 点', v_acc.points_balance, p_points;
  end if;

  v_credit := round((p_points / 100.0)::numeric, 2);

  update public.loyalty_accounts
  set points_balance = points_balance - p_points,
      updated_at = now()
  where user_id = v_uid
  returning * into v_acc;

  insert into public.loyalty_transactions (user_id, points_delta, balance_after, reason)
  values (v_uid, -p_points, v_acc.points_balance, '积分兑换钱包余额 RM ' || v_credit);

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_uid for update;

  update public.wallets
  set balance_myr = balance_myr + v_credit
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
  )
  values (
    v_uid, 'admin_credit', v_credit, v_wallet.balance_myr, 'loyalty_redeem',
    p_points || ' 会员积分兑换钱包余额', v_uid
  );

  return jsonb_build_object(
    'success', true,
    'points_redeemed', p_points,
    'wallet_credited_myr', v_credit,
    'points_balance', v_acc.points_balance
  );
end;
$$;

grant execute on function public.redeem_loyalty_points(integer) to authenticated;

-- 5. 扩展平台 CMS 设置 + 登录审计记录 + 账户自助注销
alter table public.platform_settings
  add column if not exists logo_url text not null default '',
  add column if not exists seo_title text not null default '大马优品 · MYYouPin 马来西亚综合商城',
  add column if not exists seo_description text not null default '马来西亚多商家严选购物平台，支持 FPX、TNG、GrabPay、Boost 及全马快递。',
  add column if not exists seo_keywords text not null default 'Malaysia Marketplace, MYYouPin, FPX, TNG, 白咖啡, 在线商城',
  add column if not exists allow_buyer_registration boolean not null default true,
  add column if not exists allow_merchant_registration boolean not null default false,
  add column if not exists footer_copyright text not null default '© 2026 大马优品 MYYouPin Malaysia Marketplace. All rights reserved.';

create table if not exists public.login_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null default '',
  role text not null default 'buyer',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_login_logs_user on public.login_logs(user_id, created_at desc);

alter table public.login_logs enable row level security;

drop policy if exists "login_logs_select_own" on public.login_logs;
create policy "login_logs_select_own"
  on public.login_logs for select
  using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

create or replace function public.record_login_log(p_user_agent text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prof public.profiles%rowtype;
begin
  if v_uid is null then return; end if;
  select * into v_prof from public.profiles where id = v_uid;
  insert into public.login_logs (user_id, email, role, user_agent)
  values (v_uid, coalesce(v_prof.email, ''), coalesce(v_prof.role::text, 'buyer'), left(coalesce(p_user_agent, ''), 220));
end;
$$;

grant execute on function public.record_login_log(text) to authenticated;

create or replace function public.deactivate_own_account(p_reason text default '用户主动申请停用账户')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  v_role := public.get_my_role()::text;
  if v_role = 'super_admin' then
    raise exception '超级管理员账号不可自助注销';
  end if;

  update public.profiles
  set account_status = 'suspended',
      updated_at = now()
  where id = v_uid;

  return jsonb_build_object('success', true, 'status', 'suspended');
end;
$$;

grant execute on function public.deactivate_own_account(text) to authenticated;

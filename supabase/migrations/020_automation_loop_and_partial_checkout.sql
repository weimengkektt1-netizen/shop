-- ============================================================================
-- 大马优品 MYYouPin · 020: 购物车部分勾选结算 + 自动化运营闭环 (超时关单/自动收货结算)
-- ============================================================================

-- 1. 升级 settle_order_financials：允许系统定时巡检 (auth.uid() is null 且开启 internal flag) 执行自动结算
create or replace function public.settle_order_financials(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fin public.order_financials%rowtype;
  v_order public.orders%rowtype;
  v_merchant_owner uuid;
  v_agent_admin uuid;
  v_wallet public.wallets%rowtype;
  v_actor uuid := auth.uid();
  v_is_system_cron boolean := (current_setting('app.allow_delivery_settlement', true) = 'true');
begin
  if v_actor is null and not v_is_system_cron then
    raise exception '请先登录';
  end if;

  if not v_is_system_cron and public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员或确认收货系统流程可执行结算';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then raise exception '订单不存在'; end if;

  perform public.sync_order_financial_record(p_order_id);

  select * into v_fin from public.order_financials where order_id = p_order_id for update;
  if v_fin.settlement_status = 'settled' then
    return jsonb_build_object('success', true, 'already_settled', true);
  end if;

  if v_order.order_status <> 'delivered' or v_order.payment_status <> 'paid' then
    raise exception '仅已送达且已付款的订单才可执行货款与佣金结算';
  end if;

  select owner_id into v_merchant_owner from public.merchants where id = v_fin.merchant_id;
  if v_merchant_owner is not null and v_fin.merchant_net_myr > 0 then
    insert into public.wallets (user_id) values (v_merchant_owner) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_merchant_owner for update;
    update public.wallets
    set balance_myr = balance_myr + v_fin.merchant_net_myr
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_merchant_owner, 'settlement', v_fin.merchant_net_myr, v_wallet.balance_myr,
      'order', p_order_id, '订单货款结算入账：' || v_order.order_number, coalesce(v_actor, v_merchant_owner)
    );
  end if;

  if v_fin.agent_team_id is not null and v_fin.agent_commission_myr > 0 then
    select agent_admin_id into v_agent_admin from public.agent_teams where id = v_fin.agent_team_id;
    if v_agent_admin is not null then
      insert into public.wallets (user_id) values (v_agent_admin) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_agent_admin for update;
      update public.wallets
      set balance_myr = balance_myr + v_fin.agent_commission_myr
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_agent_admin, 'commission', v_fin.agent_commission_myr, v_wallet.balance_after_myr,
        'order', p_order_id, '代理团队订单佣金入账：' || v_order.order_number, coalesce(v_actor, v_agent_admin)
      );
    end if;
  end if;

  update public.order_financials
  set settlement_status = 'settled', settled_at = now()
  where id = v_fin.id;

  return jsonb_build_object('success', true, 'settlement_status', 'settled');
end;
$$;

-- 2. 升级 place_order：支持 p_cart_item_ids 部分勾选结算（保留未勾选商品在购物车中）
drop function if exists public.place_order(uuid, jsonb, text, text, text, text, text);

create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_voucher_code text default null,
  p_idempotency_key text default null,
  p_courier_code text default 'poslaju',
  p_cart_item_ids uuid[] default null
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
  v_use_partial boolean := (p_cart_item_ids is not null and coalesce(array_length(p_cart_item_ids, 1), 0) > 0);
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

  select count(*)
  into v_item_count
  from public.cart_items ci
  where ci.cart_id = v_cart_id
    and (not v_use_partial or ci.id = any(p_cart_item_ids));

  if v_item_count = 0 then
    raise exception '请至少勾选一件购物车商品后再提交结算';
  end if;

  select count(distinct p.merchant_id)
  into v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = v_cart_id
    and (not v_use_partial or ci.id = any(p_cart_item_ids));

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
      and (not v_use_partial or ci.id = any(p_cart_item_ids))
      and (
        v_voucher_scope = 'platform'
        or (v_voucher_scope = 'merchant' and p.merchant_id = v_voucher_merchant_id)
        or (v_voucher_scope = 'agent_team' and m.agent_team_id = v_voucher_team_id)
      );

    if v_eligible_total <= 0 then
      raise exception '当前所选商品不适用该定向优惠券';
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
      and (not v_use_partial or ci.id = any(p_cart_item_ids))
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
      where ci.cart_id = v_cart_id
        and p.merchant_id = v_merchant_rec.merchant_id
        and (not v_use_partial or ci.id = any(p_cart_item_ids))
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
      where ci.cart_id = v_cart_id
        and p.merchant_id = v_merchant_rec.merchant_id
        and (not v_use_partial or ci.id = any(p_cart_item_ids))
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

  delete from public.cart_items
  where cart_id = v_cart_id
    and (not v_use_partial or id = any(p_cart_item_ids));

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders,
    'payment_ref', v_payment_ref,
    'payment_status', v_payment_status,
    'requires_payment_step', (p_payment_method not in ('wallet', 'cod'))
  );
end;
$$;

revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, uuid[]) from public;
grant execute on function public.place_order(uuid, jsonb, text, text, text, text, text, uuid[]) to authenticated;

-- 3. 自动化运营闭环巡检：超时未付款自动关单退库 + 已发货超时自动确认收货并触发财务结算
create or replace function public.get_automation_candidates_summary(
  p_unpaid_hours integer default 24,
  p_auto_confirm_days integer default 7
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unpaid_count integer := 0;
  v_auto_confirm_count integer := 0;
begin
  if auth.uid() is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可查看自动化待处理统计';
  end if;

  select count(*)
  into v_unpaid_count
  from public.orders o
  where o.order_status = 'pending'
    and o.payment_status = 'unpaid'
    and o.payment_method <> 'cod'
    and o.created_at < now() - make_interval(hours => greatest(1, coalesce(p_unpaid_hours, 24)))
    and not exists (
      select 1 from public.payment_transactions pt
      where o.id = any(pt.order_ids)
        and pt.status = 'awaiting_verification'
    );

  select count(*)
  into v_auto_confirm_count
  from public.orders o
  where o.order_status = 'shipped'
    and o.shipped_at is not null
    and o.shipped_at < now() - make_interval(days => greatest(1, coalesce(p_auto_confirm_days, 7)))
    and not exists (
      select 1 from public.after_sales_requests r
      where r.order_id = o.id
        and r.status in ('pending_merchant', 'approved_return', 'disputed_admin')
    );

  return jsonb_build_object(
    'unpaid_expired_count', v_unpaid_count,
    'auto_confirm_count', v_auto_confirm_count,
    'unpaid_hours', greatest(1, coalesce(p_unpaid_hours, 24)),
    'auto_confirm_days', greatest(1, coalesce(p_auto_confirm_days, 7))
  );
end;
$$;

revoke all on function public.get_automation_candidates_summary(integer, integer) from public;
grant execute on function public.get_automation_candidates_summary(integer, integer) to authenticated;

create or replace function public.run_marketplace_order_automation(
  p_unpaid_hours integer default 24,
  p_auto_confirm_days integer default 7
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_jwt_role text := nullif(current_setting('request.jwt.claim.role', true), '');
  v_hours integer := greatest(1, coalesce(p_unpaid_hours, 24));
  v_days integer := greatest(1, coalesce(p_auto_confirm_days, 7));
  v_order record;
  v_item record;
  v_cancelled_count integer := 0;
  v_confirmed_count integer := 0;
begin
  if v_uid is not null and v_jwt_role is distinct from 'service_role' and public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员或系统定时任务可执行订单自动化巡检';
  end if;

  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);
  perform set_config('app.allow_delivery_settlement', 'true', true);

  -- A) 超时未付款且未提交银行凭证的订单 -> 自动关单、标记支付单过期、退回 SKU 与主库存
  for v_order in
    select o.*
    from public.orders o
    where o.order_status = 'pending'
      and o.payment_status = 'unpaid'
      and o.payment_method <> 'cod'
      and o.created_at < now() - make_interval(hours => v_hours)
      and not exists (
        select 1 from public.payment_transactions pt
        where o.id = any(pt.order_ids)
          and pt.status = 'awaiting_verification'
      )
    for update of o skip locked
  loop
    for v_item in
      select product_id, variant_id, quantity
      from public.order_items
      where order_id = v_order.id
    loop
      if v_item.variant_id is not null then
        update public.product_variants
        set stock_qty = stock_qty + v_item.quantity
        where id = v_item.variant_id;
      end if;

      update public.products
      set stock_qty = stock_qty + v_item.quantity,
          actual_sold_count = greatest(0, actual_sold_count - v_item.quantity),
          sold_count = greatest(0, actual_sold_count - v_item.quantity)
      where id = v_item.product_id;
    end loop;

    update public.orders
    set order_status = 'cancelled',
        payment_status = 'cancelled',
        admin_audit_status = 'rejected',
        admin_audit_note = coalesce(nullif(admin_audit_note, ''), '超时 ' || v_hours || ' 小时未付款，系统自动取消并释放库存')
    where id = v_order.id;

    update public.payment_transactions
    set status = 'expired',
        failure_reason = '订单超过 ' || v_hours || ' 小时未付款已自动过期关闭'
    where v_order.id = any(order_ids)
      and status = 'pending';

    perform public.sync_order_financial_record(v_order.id);
    v_cancelled_count := v_cancelled_count + 1;
  end loop;

  -- B) 已发货超期且无进行中售后纠纷的订单 -> 自动确认收货并触发财务分账结算
  for v_order in
    select o.*
    from public.orders o
    where o.order_status = 'shipped'
      and o.shipped_at is not null
      and o.shipped_at < now() - make_interval(days => v_days)
      and not exists (
        select 1 from public.after_sales_requests r
        where r.order_id = o.id
          and r.status in ('pending_merchant', 'approved_return', 'disputed_admin')
      )
    for update of o skip locked
  loop
    update public.orders
    set order_status = 'delivered',
        payment_status = case
          when payment_method = 'cod' and payment_status = 'cod_pending' then 'paid'
          when payment_status = 'unpaid' then 'paid'
          else payment_status
        end,
        delivered_at = now()
    where id = v_order.id;

    perform public.sync_order_financial_record(v_order.id);
    perform public.settle_order_financials(v_order.id);
    v_confirmed_count := v_confirmed_count + 1;
  end loop;

  if v_uid is not null and (v_cancelled_count > 0 or v_confirmed_count > 0) then
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
    values (
      v_uid,
      'system_order_automation',
      'orders',
      'batch',
      '执行订单自动化闭环：自动关单 ' || v_cancelled_count || ' 笔，自动确认收货并结算 ' || v_confirmed_count || ' 笔',
      jsonb_build_object(
        'cancelled_count', v_cancelled_count,
        'confirmed_count', v_confirmed_count,
        'unpaid_hours', v_hours,
        'auto_confirm_days', v_days
      )
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'cancelled_count', v_cancelled_count,
    'confirmed_count', v_confirmed_count
  );
end;
$$;

revoke all on function public.run_marketplace_order_automation(integer, integer) from public;
grant execute on function public.run_marketplace_order_automation(integer, integer) to authenticated;

-- 4. 若数据库支持 pg_cron，自动注册每小时一次的后台订单巡检任务（未启用则静默跳过，由后台触发）
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('myyoupin_hourly_order_automation')
    where exists (
      select 1 from cron.job where jobname = 'myyoupin_hourly_order_automation'
    );
    perform cron.schedule(
      'myyoupin_hourly_order_automation',
      '0 * * * *',
      'select public.run_marketplace_order_automation(24, 7);'
    );
  end if;
exception when others then
  null;
end $$;

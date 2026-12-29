-- ============================================================================
-- 大马优品 MYYouPin · 044:
--   严格隔离买家与卖家消费权限：
--   1. 买家 (buyer) 可正常在零售商城加购、下单、支付（不可访问选品库）
--   2. 卖家 (merchant) 账号及其进货资金仅限在选品库 (purchase_sourcing_products) 消费，
--      禁止在零售商城使用购物车、提交商城订单、使用钱包支付商城付款单或提交商城付款凭证。
-- ============================================================================

-- 1. 升级 place_order：数据库事务层严禁 merchant 角色在零售商城下单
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
  v_buyer_role public.user_role;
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

  select role, account_status
  into v_buyer_role, v_buyer_status
  from public.profiles
  where id = v_buyer_id;

  if v_buyer_status is distinct from 'active' then
    raise exception '当前账号状态不可下单';
  end if;

  if v_buyer_role = 'merchant' then
    raise exception '权限隔离：商家账号及进货资金仅限在选品库进货消费，不可在零售商城下单，请使用买家账号购物';
  end if;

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
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      v_buyer_id, 'recharge', 'purchase', -v_grand_total, v_wallet.balance_myr, 'order',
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

-- 2. 升级 pay_pending_transaction_with_wallet：严禁 merchant 使用进货资金支付商城付款单
create or replace function public.pay_pending_transaction_with_wallet(p_payment_ref text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tx public.payment_transactions%rowtype;
  v_wallet public.wallets%rowtype;
  v_oid uuid;
begin
  perform set_config('app.allow_order_mutation', 'true', true);

  if v_uid is null then raise exception '请先登录'; end if;
  if public.get_my_role() = 'merchant' then
    raise exception '权限隔离：商家账号的进货资金仅限在选品库消费，不可用于支付零售商城订单';
  end if;

  select * into v_tx from public.payment_transactions
  where payment_ref = p_payment_ref and buyer_id = v_uid
  for update;
  if not found then raise exception '未找到该付款单'; end if;
  if v_tx.status = 'paid' then raise exception '该笔订单已完成付款，请勿重复扣款'; end if;
  if v_tx.status in ('expired', 'refunded') then
    raise exception '该付款单已过期关闭或已退款，请重新下单后再付款';
  end if;
  if exists (
    select 1 from public.orders
    where id = any(v_tx.order_ids)
      and order_status = 'cancelled'
  ) then
    raise exception '该付款单包含已取消订单，无法继续扣款，请重新下单';
  end if;

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_uid for update;
  if v_wallet.balance_myr < v_tx.amount_myr then
    raise exception '钱包可用余额不足（当前 RM %，需付 RM %）', v_wallet.balance_myr, v_tx.amount_myr;
  end if;

  update public.wallets
  set balance_myr = balance_myr - v_tx.amount_myr,
      total_spent_myr = total_spent_myr + v_tx.amount_myr
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_uid, 'recharge', 'purchase', -v_tx.amount_myr, v_wallet.balance_myr, 'payment', v_tx.id,
    '收银台改用钱包余额实付：' || v_tx.payment_ref, v_uid
  );

  update public.payment_transactions
  set status = 'paid',
      payment_method = 'wallet',
      gateway_provider = 'MYYouPin Internal Ledger',
      verified_at = now(),
      failure_reason = ''
  where id = v_tx.id;

  foreach v_oid in array v_tx.order_ids loop
    update public.orders
    set payment_method = 'wallet',
        payment_status = 'paid',
        order_status = case when order_status = 'pending' then 'paid' else order_status end
    where id = v_oid;
    perform public.sync_order_financial_record(v_oid);
  end loop;

  return jsonb_build_object('success', true, 'status', 'paid');
end;
$$;

revoke all on function public.pay_pending_transaction_with_wallet(text) from public;
grant execute on function public.pay_pending_transaction_with_wallet(text) to authenticated;

-- 3. 升级 submit_payment_proof：严禁 merchant 提交商城订单付款凭证
create or replace function public.submit_payment_proof(
  p_payment_ref text,
  p_proof_note text default '',
  p_proof_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.payment_transactions%rowtype;
  v_note text := trim(coalesce(p_proof_note, ''));
  v_url text := nullif(trim(coalesce(p_proof_url, '')), '');
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;
  if public.get_my_role() = 'merchant' then
    raise exception '权限隔离：商家账号仅限在选品库进货消费，不可提交零售商城订单付款凭证';
  end if;

  select * into v_tx
  from public.payment_transactions
  where payment_ref = p_payment_ref and buyer_id = auth.uid()
  for update;

  if not found then
    raise exception '未找到该付款单';
  end if;
  if v_tx.status = 'paid' then
    raise exception '该笔订单已完成付款，请勿重复提交';
  end if;
  if v_tx.status in ('expired', 'refunded') then
    raise exception '该付款单已过期关闭或已退款，无法再提交付款凭证';
  end if;
  if exists (
    select 1 from public.orders
    where id = any(v_tx.order_ids)
      and order_status = 'cancelled'
  ) then
    raise exception '该付款单关联订单已取消，无法再提交付款凭证';
  end if;
  if v_note = '' and v_url is null then
    raise exception '请上传转账截图或填写转账参考号备注';
  end if;

  update public.payment_transactions
  set
    status = 'awaiting_verification',
    proof_note = case when v_note <> '' then v_note else '买家已上传转账截图凭证' end,
    proof_url = coalesce(v_url, v_tx.proof_url),
    failure_reason = ''
  where id = v_tx.id;

  return jsonb_build_object(
    'success', true,
    'status', 'awaiting_verification',
    'proof_url', coalesce(v_url, v_tx.proof_url)
  );
end;
$$;

revoke all on function public.submit_payment_proof(text, text, text) from public;
grant execute on function public.submit_payment_proof(text, text, text) to authenticated;

-- 4. 纵深防御触发器：禁止为 merchant 角色插入新的零售商城订单（不影响历史订单更新与结算）
create or replace function public.block_merchant_mall_order_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
begin
  select role into v_role from public.profiles where id = new.buyer_id;
  if v_role = 'merchant' then
    raise exception '权限隔离：商家账号及进货资金仅限在选品库进货消费，不可创建零售商城订单';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_block_merchant_mall_order_insert on public.orders;
create trigger trg_block_merchant_mall_order_insert
  before insert on public.orders
  for each row execute function public.block_merchant_mall_order_insert();

-- 5. 收紧 carts & cart_items RLS：禁止 merchant 角色创建或操作零售商城购物车
drop policy if exists "carts_owner_manage" on public.carts;
create policy "carts_owner_manage"
  on public.carts for all
  using (buyer_id = (select auth.uid()) and public.get_my_role() <> 'merchant')
  with check (buyer_id = (select auth.uid()) and public.get_my_role() <> 'merchant');

drop policy if exists "cart_items_owner_manage" on public.cart_items;
create policy "cart_items_owner_manage"
  on public.cart_items for all
  using (
    public.get_my_role() <> 'merchant'
    and exists (
      select 1 from public.carts c
      where c.id = cart_items.cart_id and c.buyer_id = (select auth.uid())
    )
  )
  with check (
    public.get_my_role() <> 'merchant'
    and exists (
      select 1 from public.carts c
      where c.id = cart_items.cart_id and c.buyer_id = (select auth.uid())
    )
  );

-- 6. 清理历史遗留在 merchant 名下的商城购物车明细
delete from public.cart_items ci
using public.carts c, public.profiles p
where ci.cart_id = c.id
  and c.buyer_id = p.id
  and p.role = 'merchant';

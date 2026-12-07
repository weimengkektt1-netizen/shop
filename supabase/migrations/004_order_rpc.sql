-- ============================================================================
-- 大马优品 MYYouPin · Phase 2/5: 事务性结账下单 RPC (place_order)
-- ============================================================================

create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default null,
  p_payment_method text default 'fpx',
  p_notes text default ''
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

  -- 按商家分组逐个加锁并生成订单
  for v_merchant_rec in
    select distinct m.id as merchant_id, m.agent_team_id, m.status as merchant_status, m.store_name
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    join public.merchants m on m.id = p.merchant_id
    where ci.cart_id = v_cart_id
  loop
    if v_merchant_rec.merchant_status <> 'active' then
      raise exception '商家“%”当前已暂停营业，请先移除相关商品', v_merchant_rec.store_name;
    end if;

    v_subtotal := 0;

    -- 锁定该商家在购物车中的所有商品行，校验状态与库存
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

    v_total := v_subtotal + v_shipping_fee;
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
      v_total,
      coalesce(p_notes, '')
    )
    returning id into v_order_id;

    -- 插入订单商品快照并扣减库存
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

  -- 清空购物车
  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders
  );
end;
$$;

-- ============================================================================
-- 大马优品 MYYouPin · 028:
--   选品库无限供货模式：
--   1. 发布/编辑选品商品与规格时不再强制填写库存（默认无需库存限制）
--   2. 商家在选品库采购进货时不校验、不扣减选品库库存（要多少货有多少）
--   3. 依然严格校验实时进货价、仅扣除「进货充值钱包 (balance_myr)」，
--      并按实际采购数量增加商家自有店铺的商品与规格库存。
-- ============================================================================

create or replace function public.save_sourcing_product_variants(
  p_product_id uuid,
  p_variants jsonb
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
  v_product public.sourcing_products%rowtype;
  v_item jsonb;
  v_variant_id uuid;
  v_option_name text;
  v_option_value text;
  v_sku text;
  v_original_price numeric(12,2);
  v_suggested_price numeric(12,2);
  v_stock_qty integer;
  v_image_url text;
  v_index integer := 0;
  v_seen_ids uuid[] := '{}';
  v_variant_count integer;
  v_min_original numeric(12,2);
  v_min_suggested numeric(12,2);
begin
  select role, account_status into v_role, v_account_status
  from public.profiles
  where id = v_uid;
  if v_role not in ('super_admin', 'agent_admin')
     or v_account_status is distinct from 'active' then
    raise exception '只有已启用的管理员或代理管理员可以维护选品规格';
  end if;

  select * into v_product
  from public.sourcing_products
  where id = p_product_id
  for update;
  if not found then
    raise exception '选品商品不存在';
  end if;

  if p_variants is null or jsonb_typeof(p_variants) is distinct from 'array'
     or jsonb_array_length(p_variants) < 1
     or jsonb_array_length(p_variants) > 50 then
    raise exception '每件选品商品必须设置 1 至 50 个规格';
  end if;

  update public.sourcing_product_variants
  set is_active = false
  where product_id = p_product_id
    and is_active;

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
    v_index := v_index + 1;
    v_variant_id := nullif(v_item ->> 'id', '')::uuid;
    v_option_name := coalesce(nullif(trim(v_item ->> 'option_name'), ''), '规格');
    v_option_value := trim(coalesce(v_item ->> 'option_value', ''));
    v_sku := trim(coalesce(v_item ->> 'sku', ''));
    v_original_price := nullif(v_item ->> 'original_price_myr', '')::numeric;
    v_suggested_price := nullif(v_item ->> 'suggested_sale_price_myr', '')::numeric;
    v_stock_qty := greatest(0, coalesce(nullif(v_item ->> 'stock_qty', '')::integer, 0));
    v_image_url := trim(coalesce(v_item ->> 'image_url', ''));

    if v_option_value = ''
       or v_original_price is null
       or v_original_price <= 0
       or v_suggested_price is null
       or v_suggested_price < v_original_price then
      raise exception '第 % 个规格的名称或价格无效', v_index;
    end if;

    if v_variant_id is not null then
      if v_variant_id = any(v_seen_ids) then
        raise exception '同一个规格不能重复提交';
      end if;
      update public.sourcing_product_variants
      set option_name = v_option_name,
          option_value = v_option_value,
          sku = v_sku,
          original_price_myr = v_original_price,
          suggested_sale_price_myr = v_suggested_price,
          stock_qty = v_stock_qty,
          image_url = v_image_url,
          sort_order = v_index,
          is_active = true
      where id = v_variant_id
        and product_id = p_product_id;
      if not found then
        raise exception '选品规格不存在或不属于该商品';
      end if;
      v_seen_ids := array_append(v_seen_ids, v_variant_id);
    else
      insert into public.sourcing_product_variants (
        product_id, option_name, option_value, sku, original_price_myr,
        suggested_sale_price_myr, stock_qty, image_url, sort_order, is_active
      )
      values (
        p_product_id, v_option_name, v_option_value, v_sku, v_original_price,
        v_suggested_price, v_stock_qty, v_image_url, v_index, true
      )
      returning id into v_variant_id;
      v_seen_ids := array_append(v_seen_ids, v_variant_id);
    end if;
  end loop;

  select
    count(*)::integer,
    min(original_price_myr),
    min(suggested_sale_price_myr)
  into v_variant_count, v_min_original, v_min_suggested
  from public.sourcing_product_variants
  where product_id = p_product_id
    and is_active;

  update public.sourcing_products
  set original_price_myr = v_min_original,
      suggested_sale_price_myr = v_min_suggested
  where id = p_product_id;

  return jsonb_build_object(
    'success', true,
    'variant_count', v_variant_count,
    'unlimited_stock', true
  );
end;
$$;

revoke all on function public.save_sourcing_product_variants(uuid, jsonb) from public;
grant execute on function public.save_sourcing_product_variants(uuid, jsonb) to authenticated;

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
  v_source_variant public.sourcing_product_variants%rowtype;
  v_item record;
  v_store_product_id uuid;
  v_store_variant_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_variant_label text;
  v_base_price numeric(12,2);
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
      nullif(item.value ->> 'variant_id', '')::uuid as variant_id,
      sum((item.value ->> 'quantity')::numeric) as quantity,
      min((item.value ->> 'expected_unit_price_myr')::numeric) as expected_unit_price_myr,
      count(distinct (item.value ->> 'expected_unit_price_myr')::numeric) as quote_count
    from jsonb_array_elements(p_items) as item(value)
    group by
      (item.value ->> 'product_id')::uuid,
      nullif(item.value ->> 'variant_id', '')::uuid
    order by
      (item.value ->> 'product_id')::uuid,
      nullif(item.value ->> 'variant_id', '')::uuid nulls first
  loop
    if v_item.product_id is null
       or v_item.variant_id is null
       or v_item.quantity is null
       or v_item.quantity <> trunc(v_item.quantity)
       or v_item.quantity < 1
       or v_item.quantity > 99999
       or v_item.quote_count <> 1
       or v_item.expected_unit_price_myr is null then
      raise exception '进货车规格或数量无效，请刷新后重新选择规格';
    end if;
    v_cart_snapshot := v_cart_snapshot || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_item.product_id,
        'variant_id', v_item.variant_id,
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

  -- 校验商品与规格有效性及实时进货价（选品库无限供货，不再校验或扣减选品库库存）
  for v_item in
    select
      (item.value ->> 'product_id')::uuid as product_id,
      nullif(item.value ->> 'variant_id', '')::uuid as variant_id,
      sum((item.value ->> 'quantity')::numeric) as quantity,
      min((item.value ->> 'expected_unit_price_myr')::numeric) as expected_unit_price_myr
    from jsonb_array_elements(p_items) as item(value)
    group by
      (item.value ->> 'product_id')::uuid,
      nullif(item.value ->> 'variant_id', '')::uuid
    order by
      (item.value ->> 'product_id')::uuid,
      nullif(item.value ->> 'variant_id', '')::uuid nulls first
  loop
    v_quantity := v_item.quantity::integer;
    select * into v_source
    from public.sourcing_products
    where id = v_item.product_id and status = 'active';
    if not found then
      raise exception '选品商品已下架或不存在，请刷新后重试';
    end if;

    select * into v_source_variant
    from public.sourcing_product_variants
    where id = v_item.variant_id
      and product_id = v_source.id
      and is_active;
    if not found then
      raise exception '该商品规格已下架或不存在，请刷新后重试';
    end if;
    if v_source_variant.original_price_myr <> v_item.expected_unit_price_myr then
      raise exception '规格进货价已调整，请刷新购物车确认新价格';
    end if;
    v_total := v_total + v_source_variant.original_price_myr * v_quantity;
  end loop;

  if v_wallet.balance_myr < v_total then
    raise exception '进货充值钱包余额不足（当前 RM %，本次进货需 RM %），请先充值',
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
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type,
    reference_id, note, created_by
  )
  values (
    v_uid, 'recharge', 'sourcing_purchase', -v_total, v_wallet.balance_myr, 'sourcing_order',
    v_order_id, '选品库商家进货：' || v_order_number, v_uid
  );

  perform set_config('app.allow_sourcing_purchase', 'true', true);

  for v_item in
    select
      (item.value ->> 'product_id')::uuid as product_id,
      nullif(item.value ->> 'variant_id', '')::uuid as variant_id,
      sum((item.value ->> 'quantity')::numeric)::integer as quantity
    from jsonb_array_elements(p_items) as item(value)
    group by
      (item.value ->> 'product_id')::uuid,
      nullif(item.value ->> 'variant_id', '')::uuid
    order by
      (item.value ->> 'product_id')::uuid,
      nullif(item.value ->> 'variant_id', '')::uuid nulls first
  loop
    v_quantity := v_item.quantity;
    select * into v_source
    from public.sourcing_products
    where id = v_item.product_id;
    select * into v_source_variant
    from public.sourcing_product_variants
    where id = v_item.variant_id
      and product_id = v_source.id;
    v_variant_label := v_source_variant.option_name || ': ' || v_source_variant.option_value;

    select id into v_store_product_id
    from public.products
    where merchant_id = v_merchant_id
      and sourcing_product_id = v_source.id
    for update;

    if v_store_product_id is null then
      select min(suggested_sale_price_myr) into v_base_price
      from public.sourcing_product_variants
      where product_id = v_source.id
        and is_active;
      insert into public.products (
        merchant_id, category_id, name, slug, sku, description, price_myr,
        stock_qty, low_stock_threshold, weight_grams, video_url, specs_json,
        status, sourcing_product_id
      )
      values (
        v_merchant_id, v_source.category_id, v_source.name,
        'source-' || replace(v_source.id::text, '-', '') || '-' || replace(v_merchant_id::text, '-', ''),
        v_source.sku, v_source.description, coalesce(v_base_price, v_source.suggested_sale_price_myr),
        0, v_source.low_stock_threshold, v_source.weight_grams,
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
    end if;

    select id into v_store_variant_id
    from public.product_variants
    where merchant_id = v_merchant_id
      and sourcing_product_variant_id = v_source_variant.id
    for update;

    if v_store_variant_id is null then
      insert into public.product_variants (
        product_id, merchant_id, option_name, option_value, sku, price_myr,
        stock_qty, weight_grams, image_url, sort_order, sourcing_product_variant_id
      )
      values (
        v_store_product_id, v_merchant_id,
        v_source_variant.option_name, v_source_variant.option_value,
        v_source_variant.sku, v_source_variant.suggested_sale_price_myr,
        v_quantity, v_source.weight_grams, v_source_variant.image_url,
        v_source_variant.sort_order, v_source_variant.id
      )
      returning id into v_store_variant_id;
    else
      update public.product_variants
      set stock_qty = stock_qty + v_quantity
      where id = v_store_variant_id;
    end if;

    update public.products
    set stock_qty = stock_qty + v_quantity
    where id = v_store_product_id;

    insert into public.sourcing_order_items (
      order_id, sourcing_product_id, sourcing_product_variant_id,
      store_product_id, store_variant_id, product_name_snapshot,
      sku_snapshot, variant_label_snapshot, quantity, unit_price_myr,
      line_total_myr
    )
    values (
      v_order_id, v_source.id, v_source_variant.id, v_store_product_id,
      v_store_variant_id, v_source.name || ' [' || v_variant_label || ']',
      coalesce(nullif(v_source_variant.sku, ''), v_source.sku, ''),
      v_variant_label, v_quantity, v_source_variant.original_price_myr,
      v_source_variant.original_price_myr * v_quantity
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

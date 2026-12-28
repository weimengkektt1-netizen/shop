-- ============================================================================
-- 大马优品 MYYouPin · 041: 超级管理员（网站总管理）新增两项核心权限
--   1. 为商家回复买家问答：
--      - 加固 product_questions 更新 RLS（显式 with check 允许 super_admin 与所属商家）
--      - 允许 super_admin 在 buyer_merchant 店铺咨询会话中以商家身份代回复买家
--   2. 为卖家从选品库进货：
--      - 扩展 purchase_sourcing_products 支持可选参数 p_target_merchant_id
--      - 仅 super_admin 可指定目标商家，从该商家「进货充值钱包」扣款并同步商品与库存到该商家店铺
--      - sourcing_orders 记录 operated_by / purchased_by 便于审计，并放宽商家查看本店代进货记录
-- ============================================================================

-- 1. 商品问答 product_questions：确保 super_admin 与商家均具备完整 UPDATE (using + with check) 权限
drop policy if exists "product_questions_reply_update" on public.product_questions;
create policy "product_questions_reply_update"
  on public.product_questions for update
  using (
    merchant_id = public.get_my_merchant_id()
    or public.get_my_role() = 'super_admin'
  )
  with check (
    merchant_id = public.get_my_merchant_id()
    or public.get_my_role() = 'super_admin'
  );

-- 2. 站内买家-商家会话 (buyer_merchant)：允许 super_admin 选择以「商家」身份代回复买家，同时防非管理员伪造角色
create or replace function public.support_message_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_conv_type text;
begin
  select role::text into v_role from public.profiles where id = auth.uid();

  if v_role = 'super_admin' and new.sender_role = 'merchant' then
    select conversation_type into v_conv_type
    from public.support_conversations
    where id = new.conversation_id;

    if v_conv_type = 'buyer_merchant' then
      new.sender_role := 'merchant';
    else
      new.sender_role := 'super_admin';
    end if;
  else
    new.sender_role := coalesce(v_role, 'buyer');
  end if;

  if new.sender_id is null then
    new.sender_id := auth.uid();
  end if;
  return new;
end;
$$;

create or replace function public.handle_new_support_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
  v_conv_type text;
begin
  if auth.uid() is not null then
    new.sender_id := auth.uid();
    select role into v_role from public.profiles where id = auth.uid();

    if v_role = 'super_admin' and new.sender_role = 'merchant' then
      select conversation_type into v_conv_type
      from public.support_conversations
      where id = new.conversation_id;

      if v_conv_type = 'buyer_merchant' then
        new.sender_role := 'merchant';
      else
        new.sender_role := 'super_admin';
      end if;
    else
      new.sender_role := coalesce(v_role, 'buyer');
    end if;
  end if;

  update public.support_conversations
  set last_message_at = now(),
      last_message_preview = left(trim(new.body), 120),
      status = case
        when new.sender_role not in ('super_admin', 'merchant') and status = 'resolved' then 'open'
        else status
      end
  where id = new.conversation_id;

  return new;
end;
$$;

-- 3. 选品库进货订单表：记录实际操作人 (purchased_by)，并允许商家查看管理员代其采购的选品订单
alter table public.sourcing_orders
  add column if not exists purchased_by uuid references public.profiles(id) on delete set null;

update public.sourcing_orders
set purchased_by = buyer_id
where purchased_by is null;

drop policy if exists "sourcing_orders_select_scoped" on public.sourcing_orders;
create policy "sourcing_orders_select_scoped"
on public.sourcing_orders for select
using (
  buyer_id = auth.uid()
  or merchant_id = public.get_my_merchant_id()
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
        or so.merchant_id = public.get_my_merchant_id()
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

-- 4. 升级 purchase_sourcing_products RPC：支持 super_admin 传入 p_target_merchant_id 代卖家进货
drop function if exists public.purchase_sourcing_products(jsonb, uuid);
drop function if exists public.purchase_sourcing_products(jsonb, uuid, uuid);

create or replace function public.purchase_sourcing_products(
  p_items jsonb,
  p_request_id uuid,
  p_target_merchant_id uuid default null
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
  v_is_proxy boolean := false;
  v_merchant_id uuid;
  v_wallet_owner_id uuid;
  v_store_name text := '';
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
    raise exception '只有已登录商家或网站总管理可以执行选品库进货';
  end if;

  select role, account_status into v_role, v_account_status
  from public.profiles
  where id = v_uid;

  if v_account_status is distinct from 'active'
     or v_role not in ('merchant', 'super_admin') then
    raise exception '只有已启用的商家或网站总管理可以购买选品库商品';
  end if;

  if p_request_id is null then
    raise exception '进货请求编号不能为空';
  end if;

  if p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception '进货车商品数量无效';
  end if;

  if v_role = 'super_admin' then
    if p_target_merchant_id is null then
      raise exception '请先选择要代为进货的目标商家店铺';
    end if;
    select id, owner_id, store_name
      into v_merchant_id, v_wallet_owner_id, v_store_name
    from public.merchants
    where id = p_target_merchant_id and status = 'active';
    if v_merchant_id is null or v_wallet_owner_id is null then
      raise exception '未找到已启用的目标商家店铺';
    end if;
    v_is_proxy := true;
  else
    select id, owner_id, store_name
      into v_merchant_id, v_wallet_owner_id, v_store_name
    from public.merchants
    where owner_id = v_uid and status = 'active';
    if v_merchant_id is null then
      raise exception '未找到已启用的商家店铺';
    end if;
    if p_target_merchant_id is not null and p_target_merchant_id <> v_merchant_id then
      raise exception '仅网站总管理可代其他商家进货';
    end if;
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
    select * into v_wallet from public.wallets where user_id = v_wallet_owner_id;
    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'proxy', v_is_proxy,
      'merchant_id', v_merchant_id,
      'store_name', v_store_name,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'total_myr', v_order.total_myr,
      'balance_myr', coalesce(v_wallet.balance_myr, 0)
    );
  end if;

  insert into public.wallets (user_id)
  values (v_wallet_owner_id)
  on conflict (user_id) do nothing;
  select * into v_wallet
  from public.wallets
  where user_id = v_wallet_owner_id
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
      'proxy', v_is_proxy,
      'merchant_id', v_merchant_id,
      'store_name', v_store_name,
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
    if v_is_proxy then
      raise exception '商家「%」进货充值钱包余额不足（当前 RM %，本次进货需 RM %），请先为该商家充值',
        v_store_name, v_wallet.balance_myr, v_total;
    else
      raise exception '进货充值钱包余额不足（当前 RM %，本次进货需 RM %），请先充值',
        v_wallet.balance_myr, v_total;
    end if;
  end if;

  v_order_number := 'SC' || to_char(clock_timestamp(), 'YYMMDDHH24MISS')
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.sourcing_orders (
    order_number, request_id, merchant_id, buyer_id, purchased_by, total_myr, request_snapshot
  )
  values (
    v_order_number, p_request_id, v_merchant_id, v_wallet_owner_id, v_uid, v_total, v_cart_snapshot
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
    v_wallet_owner_id,
    'recharge',
    'sourcing_purchase',
    -v_total,
    v_wallet.balance_myr,
    'sourcing_order',
    v_order_id,
    case
      when v_is_proxy then '管理员代商家选品库进货（' || v_store_name || '）：' || v_order_number
      else '选品库商家进货：' || v_order_number
    end,
    v_uid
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

  if v_is_proxy then
    insert into public.admin_audit_logs (
      admin_id, action, target_type, target_id, summary, metadata
    )
    values (
      v_uid,
      'admin_proxy_sourcing_purchase',
      'merchant',
      v_merchant_id::text,
      '网站总管理代商家「' || v_store_name || '」选品库进货：' || v_order_number || '（RM ' || v_total || '）',
      jsonb_build_object(
        'order_id', v_order_id,
        'order_number', v_order_number,
        'store_name', v_store_name,
        'total_myr', v_total,
        'balance_after_myr', v_wallet.balance_myr
      )
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'proxy', v_is_proxy,
    'merchant_id', v_merchant_id,
    'store_name', v_store_name,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_myr', v_total,
    'balance_myr', v_wallet.balance_myr
  );
end;
$$;

revoke all on function public.purchase_sourcing_products(jsonb, uuid, uuid) from public;
grant execute on function public.purchase_sourcing_products(jsonb, uuid, uuid) to authenticated;

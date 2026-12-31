-- ============================================================================
-- 大马优品 MYYouPin · 050:
--   聊天内店铺商品询问 & 买卖双方双向议价/开价系统 (chat_price_offers)
--   1. 新增 public.chat_price_offers 表（严格 RLS + Realtime）
--   2. create_chat_price_offer：买家 / 商家（及代回复超管）在 buyer_merchant 聊天内
--      针对该店铺在售商品发起开价/报价（如原价 RM 50，买 100 件每个 RM 45），并自动发送结构化开价卡片消息
--   3. respond_chat_price_offer：对方可同意/拒绝开价，发起方可撤回开价，实时同步状态与聊天通知
--   4. place_negotiated_offer_order：双方达成协议后，买家按服务器锁定的协商单价与数量原子下单结账
-- ============================================================================

create table if not exists public.chat_price_offers (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.support_conversations(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  proposer_id uuid not null references public.profiles(id) on delete cascade,
  proposer_side text not null check (proposer_side in ('buyer', 'merchant')),
  product_name_snapshot text not null,
  product_slug_snapshot text not null default '',
  product_image_snapshot text not null default '',
  variant_label_snapshot text not null default '',
  original_unit_price_myr numeric(12,2) not null check (original_unit_price_myr > 0),
  offered_unit_price_myr numeric(12,2) not null check (offered_unit_price_myr >= 0.10),
  quantity integer not null check (quantity >= 1 and quantity <= 100000),
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled', 'ordered')),
  responded_by uuid references public.profiles(id) on delete set null,
  responded_at timestamptz,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_price_offers_conv
  on public.chat_price_offers(conversation_id, created_at desc);

create index if not exists idx_chat_price_offers_buyer
  on public.chat_price_offers(buyer_id, status);

create index if not exists idx_chat_price_offers_merchant
  on public.chat_price_offers(merchant_id, status);

drop trigger if exists trg_chat_price_offers_updated_at on public.chat_price_offers;
create trigger trg_chat_price_offers_updated_at
  before update on public.chat_price_offers
  for each row execute function public.set_updated_at();

alter table public.chat_price_offers enable row level security;

drop policy if exists "chat_price_offers_select_participants" on public.chat_price_offers;
create policy "chat_price_offers_select_participants"
  on public.chat_price_offers for select
  to authenticated
  using (
    buyer_id = (select auth.uid())
    or proposer_id = (select auth.uid())
    or merchant_id = public.get_my_merchant_id()
    or public.get_my_role() = 'super_admin'
    or (
      public.get_my_role() = 'agent_admin'
      and exists (
        select 1 from public.merchants m
        where m.id = chat_price_offers.merchant_id
          and m.agent_team_id = public.get_my_agent_team_id()
      )
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.chat_price_offers;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 1. 发起开价 / 还价 RPC
create or replace function public.create_chat_price_offer(
  p_conversation_id uuid,
  p_product_id uuid,
  p_variant_id uuid default null,
  p_quantity integer default 1,
  p_offered_unit_price_myr numeric default 0,
  p_note text default '',
  p_as_merchant boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_status public.account_status;
  v_conv public.support_conversations%rowtype;
  v_merchant public.merchants%rowtype;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_has_variant boolean := false;
  v_proposer_side text;
  v_sender_role public.user_role;
  v_original_price numeric(12,2);
  v_offered_price numeric(12,2);
  v_qty integer;
  v_variant_label text := '';
  v_image_url text := '';
  v_clean_note text := left(trim(coalesce(p_note, '')), 200);
  v_offer public.chat_price_offers%rowtype;
  v_card_json jsonb;
  v_headline text;
  v_msg_body text;
begin
  if v_uid is null then
    raise exception '请先登录后再发起开价';
  end if;

  select role, account_status into v_role, v_status
  from public.profiles where id = v_uid;

  if v_status is distinct from 'active' then
    raise exception '当前账号状态不可发起开价';
  end if;

  select * into v_conv
  from public.support_conversations
  where id = p_conversation_id;

  if not found then
    raise exception '会话不存在';
  end if;

  if v_conv.conversation_type <> 'buyer_merchant' or v_conv.merchant_id is null then
    raise exception '仅支持在「买家 ↔ 店铺客服」会话中发起商品开价协商';
  end if;

  if v_conv.status = 'closed' then
    raise exception '当前会话已关闭，请开启新会话后再协商开价';
  end if;

  select * into v_merchant
  from public.merchants
  where id = v_conv.merchant_id;

  if not found or v_merchant.status <> 'active' then
    raise exception '该店铺当前不可进行商品开价协商';
  end if;

  -- Determine proposer side with strict ownership verification
  if v_uid = v_merchant.owner_id then
    v_proposer_side := 'merchant';
    v_sender_role := 'merchant';
  elsif v_role = 'super_admin' then
    v_proposer_side := 'merchant';
    v_sender_role := case when p_as_merchant then 'merchant' else 'super_admin' end;
  elsif v_uid = v_conv.buyer_id or v_uid = v_conv.initiator_id then
    if v_role = 'merchant' then
      raise exception '商家账号不可作为买家发起商品开价';
    end if;
    v_proposer_side := 'buyer';
    v_sender_role := v_role;
  else
    raise exception '您无权在此会话中发起开价';
  end if;

  v_qty := coalesce(p_quantity, 0);
  if v_qty < 1 or v_qty > 100000 then
    raise exception '购买数量须在 1 至 100,000 件之间';
  end if;

  v_offered_price := round(coalesce(p_offered_unit_price_myr, 0)::numeric, 2);
  if v_offered_price < 0.10 or v_offered_price > 999999.99 then
    raise exception '开价单价须在 RM 0.10 至 RM 999,999.99 之间';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and merchant_id = v_conv.merchant_id;

  if not found then
    raise exception '该商品不属于当前对话的商家店铺';
  end if;

  if v_product.status <> 'active' then
    raise exception '该商品当前未上架，无法发起开价';
  end if;

  if p_variant_id is not null then
    select * into v_variant
    from public.product_variants
    where id = p_variant_id and product_id = v_product.id;

    if not found or v_variant.is_active = false then
      raise exception '所选商品规格无效或已下架';
    end if;
    v_has_variant := true;
    v_original_price := round(coalesce(v_variant.price_myr, v_product.price_myr)::numeric, 2);
    v_variant_label := trim(coalesce(v_variant.option_name, '') || ': ' || coalesce(v_variant.option_value, ''));
    v_image_url := coalesce(nullif(trim(coalesce(v_variant.image_url, '')), ''), '');
  else
    v_original_price := round(v_product.price_myr::numeric, 2);
  end if;

  if v_image_url = '' then
    select pi.image_url into v_image_url
    from public.product_images pi
    where pi.product_id = v_product.id
    order by pi.is_primary desc, pi.sort_order asc
    limit 1;
    v_image_url := coalesce(v_image_url, '');
  end if;

  insert into public.chat_price_offers (
    conversation_id,
    merchant_id,
    buyer_id,
    product_id,
    variant_id,
    proposer_id,
    proposer_side,
    product_name_snapshot,
    product_slug_snapshot,
    product_image_snapshot,
    variant_label_snapshot,
    original_unit_price_myr,
    offered_unit_price_myr,
    quantity,
    note,
    status
  )
  values (
    v_conv.id,
    v_conv.merchant_id,
    v_conv.buyer_id,
    v_product.id,
    case when v_has_variant then v_variant.id else null end,
    v_uid,
    v_proposer_side,
    v_product.name,
    coalesce(v_product.slug, ''),
    v_image_url,
    v_variant_label,
    v_original_price,
    v_offered_price,
    v_qty,
    v_clean_note,
    'pending'
  )
  returning * into v_offer;

  v_card_json := jsonb_build_object(
    'offer_id', v_offer.id,
    'product_id', v_offer.product_id,
    'variant_id', v_offer.variant_id,
    'slug', v_offer.product_slug_snapshot,
    'name', v_offer.product_name_snapshot,
    'variant', v_offer.variant_label_snapshot,
    'image_url', v_offer.product_image_snapshot,
    'proposer_side', v_offer.proposer_side,
    'original_unit_price_myr', v_offer.original_unit_price_myr,
    'offered_unit_price_myr', v_offer.offered_unit_price_myr,
    'quantity', v_offer.quantity,
    'total_myr', round((v_offer.offered_unit_price_myr * v_offer.quantity)::numeric, 2),
    'note', v_offer.note
  );

  v_headline := case when v_proposer_side = 'buyer' then '【买家开价】' else '【商家报价】' end
    || left(v_offer.product_name_snapshot, 48)
    || ' · ' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
    || '（原价 RM ' || trim(to_char(v_offer.original_unit_price_myr, 'FM999999990.00')) || '）';

  if v_clean_note <> '' then
    v_headline := v_headline || ' — ' || v_clean_note;
  end if;

  v_msg_body := v_headline || E'\n[[OFFER_CARD:' || v_card_json::text || ']]';

  insert into public.support_messages (conversation_id, sender_id, sender_role, body)
  values (v_conv.id, v_uid, v_sender_role, v_msg_body);

  return jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
end;
$$;

revoke all on function public.create_chat_price_offer(uuid, uuid, uuid, integer, numeric, text, boolean) from public;
grant execute on function public.create_chat_price_offer(uuid, uuid, uuid, integer, numeric, text, boolean) to authenticated;

-- 2. 响应开价（同意 / 拒绝 / 撤回）RPC
create or replace function public.respond_chat_price_offer(
  p_offer_id uuid,
  p_action text,
  p_as_merchant boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_offer public.chat_price_offers%rowtype;
  v_merchant public.merchants%rowtype;
  v_actor_side text;
  v_sender_role public.user_role;
  v_next_status text;
  v_notice_body text;
  v_total numeric(12,2);
begin
  if v_uid is null then
    raise exception '请先登录后再操作开价';
  end if;

  if p_action not in ('accept', 'reject', 'cancel') then
    raise exception '无效的操作类型';
  end if;

  select role into v_role from public.profiles where id = v_uid;

  select * into v_offer
  from public.chat_price_offers
  where id = p_offer_id
  for update;

  if not found then
    raise exception '开价单不存在';
  end if;

  if v_offer.status <> 'pending' then
    raise exception '该开价单当前状态已变更（%），无法重复操作', v_offer.status;
  end if;

  select * into v_merchant from public.merchants where id = v_offer.merchant_id;

  if v_uid = v_merchant.owner_id then
    v_actor_side := 'merchant';
    v_sender_role := 'merchant';
  elsif v_role = 'super_admin' then
    v_actor_side := 'merchant';
    v_sender_role := case when p_as_merchant then 'merchant' else 'super_admin' end;
  elsif v_uid = v_offer.buyer_id then
    v_actor_side := 'buyer';
    v_sender_role := v_role;
  else
    raise exception '您无权操作该开价单';
  end if;

  if p_action = 'cancel' then
    if v_actor_side <> v_offer.proposer_side then
      raise exception '仅发起方本人可撤回开价';
    end if;
    v_next_status := 'cancelled';
  else
    if v_actor_side = v_offer.proposer_side then
      raise exception '请等待对方确认或使用撤回/重新开价功能';
    end if;
    v_next_status := case when p_action = 'accept' then 'accepted' else 'rejected' end;
  end if;

  update public.chat_price_offers
  set
    status = v_next_status,
    responded_by = v_uid,
    responded_at = now()
  where id = v_offer.id
  returning * into v_offer;

  v_total := round((v_offer.offered_unit_price_myr * v_offer.quantity)::numeric, 2);

  if v_next_status = 'accepted' then
    v_notice_body := '✅ ' || (case when v_actor_side = 'merchant' then '商家' else '买家' end)
      || '已同意协商开价：' || left(v_offer.product_name_snapshot, 50)
      || '（' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
      || ' = RM ' || trim(to_char(v_total, 'FM999999990.00')) || '），买家现在可直接按协商价下单结账！';
  elsif v_next_status = 'rejected' then
    v_notice_body := '❌ ' || (case when v_actor_side = 'merchant' then '商家' else '买家' end)
      || '暂未接受该开价（' || left(v_offer.product_name_snapshot, 40)
      || ' · ' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
      || '），双方可继续沟通或发起新的开价。';
  else
    v_notice_body := '↩️ ' || (case when v_actor_side = 'merchant' then '商家' else '买家' end)
      || '已撤回对「' || left(v_offer.product_name_snapshot, 40) || '」的开价。';
  end if;

  insert into public.support_messages (conversation_id, sender_id, sender_role, body)
  values (v_offer.conversation_id, v_uid, v_sender_role, v_notice_body);

  return jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
end;
$$;

revoke all on function public.respond_chat_price_offer(uuid, text, boolean) from public;
grant execute on function public.respond_chat_price_offer(uuid, text, boolean) to authenticated;

-- 3. 买家按已达成协议的协商开价原子下单 RPC
create or replace function public.place_negotiated_offer_order(
  p_offer_id uuid,
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_idempotency_key text default null,
  p_courier_code text default 'poslaju'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_buyer_id uuid := auth.uid();
  v_buyer_role public.user_role;
  v_buyer_status public.account_status;
  v_offer public.chat_price_offers%rowtype;
  v_merchant public.merchants%rowtype;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_has_variant boolean := false;
  v_available_stock integer;
  v_item_weight_grams integer := 500;
  v_existing_orders jsonb;
  v_payment_ref text;
  v_clean_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_settings record;
  v_state text;
  v_is_east boolean;
  v_carrier_code text := coalesce(nullif(trim(coalesce(p_courier_code, '')), ''), 'poslaju');
  v_carrier_name text := 'Pos Laju';
  v_west_base numeric(12,2) := 8.00;
  v_west_per_kg numeric(12,2) := 2.50;
  v_east_base numeric(12,2) := 15.00;
  v_east_per_kg numeric(12,2) := 6.00;
  v_carrier_free_threshold numeric(12,2) := null;
  v_free_threshold numeric(12,2);
  v_order_weight_grams integer;
  v_extra_kg integer;
  v_subtotal numeric(12,2);
  v_shipping_fee numeric(12,2);
  v_total numeric(12,2);
  v_gateway_enabled boolean := true;
  v_gateway_provider text := 'External Gateway';
  v_order_status public.order_status;
  v_payment_status text;
  v_pay_tx_status text;
  v_order_id uuid;
  v_order_number text;
  v_wallet public.wallets%rowtype;
  v_order_notes text;
  v_created_orders jsonb;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

  if v_buyer_id is null then
    raise exception '请先登录后再下单';
  end if;

  select role, account_status into v_buyer_role, v_buyer_status
  from public.profiles where id = v_buyer_id;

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
    raise exception '请提供完整的收货地址';
  end if;
  if coalesce(p_shipping_snapshot->>'postcode', '') !~ '^\d{5}$' then
    raise exception '邮编必须为 5 位数字';
  end if;

  select * into v_offer
  from public.chat_price_offers
  where id = p_offer_id
  for update;

  if not found then
    raise exception '协商报价单不存在';
  end if;

  if v_offer.buyer_id <> v_buyer_id then
    raise exception '仅该协商报价单的买家本人可使用此专享价下单';
  end if;

  if v_offer.status = 'ordered' then
    raise exception '该协商报价单已完成下单，请勿重复提交';
  end if;

  if v_offer.status <> 'accepted' then
    raise exception '该开价尚未达成一致，请等待双方同意后再下单';
  end if;

  select * into v_merchant from public.merchants where id = v_offer.merchant_id;
  if not found or v_merchant.status <> 'active' then
    raise exception '该商家当前已暂停营业，暂不可下单';
  end if;

  select * into v_product
  from public.products
  where id = v_offer.product_id and merchant_id = v_offer.merchant_id
  for update;

  if not found or v_product.status <> 'active' then
    raise exception '该商品已下架，无法按协商价下单';
  end if;

  if v_offer.variant_id is not null then
    select * into v_variant
    from public.product_variants
    where id = v_offer.variant_id and product_id = v_product.id
    for update;

    if not found or v_variant.is_active = false then
      raise exception '该商品对应规格已下架，无法下单';
    end if;
    v_has_variant := true;
    v_available_stock := v_variant.stock_qty;
    v_item_weight_grams := coalesce(v_variant.weight_grams, v_product.weight_grams, 500);
  else
    v_available_stock := v_product.stock_qty;
    v_item_weight_grams := coalesce(v_product.weight_grams, 500);
  end if;

  if v_available_stock < v_offer.quantity then
    raise exception '商品“%”当前现货库存不足（仅剩 % 件，协商数量 % 件），请联系商家补货后再下单', v_product.name, v_available_stock, v_offer.quantity;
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

  v_state := coalesce(p_shipping_snapshot->>'state', '');
  v_is_east := v_state in ('Sabah', 'Sarawak', 'W.P. Labuan');

  v_subtotal := round((v_offer.offered_unit_price_myr * v_offer.quantity)::numeric, 2);
  v_order_weight_grams := greatest(1, v_item_weight_grams) * v_offer.quantity;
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

  v_total := v_subtotal + v_shipping_fee;
  v_order_number := 'MY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_order_notes := trim(
    '[议价专享：' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
    || '（原价 RM ' || trim(to_char(v_offer.original_unit_price_myr, 'FM999999990.00')) || '）]'
    || case when trim(coalesce(p_notes, '')) <> '' then ' ' || trim(p_notes) else '' end
  );

  insert into public.orders (
    order_number, buyer_id, merchant_id, agent_team_id, shipping_address_id,
    shipping_snapshot, payment_method, payment_status, order_status,
    subtotal_myr, shipping_fee_myr, discount_myr, voucher_code, total_myr,
    notes, idempotency_key, courier_code, courier_name, total_weight_grams
  )
  values (
    v_order_number, v_buyer_id, v_merchant.id, v_merchant.agent_team_id, p_address_id,
    p_shipping_snapshot, coalesce(p_payment_method, 'fpx'), v_payment_status, v_order_status,
    v_subtotal, v_shipping_fee, 0, null, v_total,
    v_order_notes, v_clean_idem, v_carrier_code, v_carrier_name, v_order_weight_grams
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, merchant_id, variant_id, variant_label, product_name_snapshot,
    unit_price_myr, quantity, line_total_myr
  )
  values (
    v_order_id,
    v_product.id,
    v_merchant.id,
    case when v_has_variant then v_variant.id else null end,
    coalesce(v_offer.variant_label_snapshot, ''),
    case when coalesce(v_offer.variant_label_snapshot, '') <> '' then v_product.name || ' [' || v_offer.variant_label_snapshot || ']' else v_product.name end,
    v_offer.offered_unit_price_myr,
    v_offer.quantity,
    v_subtotal
  );

  if v_has_variant then
    update public.product_variants
    set stock_qty = greatest(0, stock_qty - v_offer.quantity)
    where id = v_variant.id;
  end if;

  update public.products
  set stock_qty = greatest(0, stock_qty - v_offer.quantity),
      actual_sold_count = actual_sold_count + v_offer.quantity,
      sold_count = actual_sold_count + v_offer.quantity
  where id = v_product.id;

  perform public.sync_order_financial_record(v_order_id);

  if p_payment_method = 'wallet' then
    insert into public.wallets (user_id) values (v_buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_buyer_id for update;

    if v_wallet.balance_myr < v_total then
      raise exception '钱包余额不足（当前 RM %，本单应付 RM %），请先充值或更换其他支付方式', v_wallet.balance_myr, v_total;
    end if;

    update public.wallets
    set balance_myr = balance_myr - v_total,
        total_spent_myr = total_spent_myr + v_total
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_buyer_id, 'recharge', 'purchase', -v_total, v_wallet.balance_myr, 'order', v_order_id,
      '协商专享价订单余额支付：' || v_order_number, v_buyer_id
    );
  end if;

  v_payment_ref := 'PAY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.payment_transactions (
    payment_ref, buyer_id, order_ids, payment_method, amount_myr, status, gateway_provider
  )
  values (
    v_payment_ref,
    v_buyer_id,
    array[v_order_id],
    coalesce(p_payment_method, 'fpx'),
    v_total,
    v_pay_tx_status,
    v_gateway_provider
  );

  update public.chat_price_offers
  set status = 'ordered',
      order_id = v_order_id
  where id = v_offer.id;

  insert into public.support_messages (conversation_id, sender_id, sender_role, body)
  values (
    v_offer.conversation_id,
    v_buyer_id,
    v_buyer_role,
    '🛒 买家已按协商价下单：' || v_order_number || '（' || v_offer.quantity || '件 × RM '
      || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
      || '，订单总额 RM ' || trim(to_char(v_total, 'FM999999990.00')) || '）'
  );

  v_created_orders := jsonb_build_array(
    jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'merchant_id', v_merchant.id,
      'total_myr', v_total
    )
  );

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders,
    'payment_ref', v_payment_ref
  );
end;
$$;

revoke all on function public.place_negotiated_offer_order(uuid, uuid, jsonb, text, text, text, text) from public;
grant execute on function public.place_negotiated_offer_order(uuid, uuid, jsonb, text, text, text, text) to authenticated;

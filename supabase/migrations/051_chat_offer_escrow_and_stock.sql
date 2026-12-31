-- ============================================================================
-- 大马优品 MYYouPin · 051:
--   聊天协商开价升级 —— 强制买家预付平台冻结 + 卖家库存校验接单 + 确认收货后下放货款 + 拒绝自动全额退款
--   业务闭环：
--   1. 买家发起开价（或同意商家报价并付款）时，必须先从买家钱包扣除并冻结协商总价（wallets.frozen_myr），
--      由平台临时托管，并锁定收货地址。
--   2. 卖家同意接单时，数据库事务严格校验卖家店铺对应商品/规格的现货库存 >= 协商数量：
--      - 库存不足则拒绝接单并提示卖家补货；
--      - 库存充足则原子扣减库存、将买家冻结资金转为正式已付款托管订单（orders + order_items + order_financials），
--        资金在订单完成（买家确认收货 delivered -> settle_order_financials）后自动下放至卖家收益钱包。
--   3. 若卖家不同意协商（reject）或买家在接单前撤回（cancel），平台立即原子解冻并全额返还冻结货款至买家钱包。
-- ============================================================================

alter table public.chat_price_offers
  add column if not exists escrow_amount_myr numeric(12,2) not null default 0 check (escrow_amount_myr >= 0),
  add column if not exists escrow_status text not null default 'unpaid' check (escrow_status in ('unpaid', 'frozen', 'released_to_order', 'refunded')),
  add column if not exists escrow_paid_at timestamptz,
  add column if not exists escrow_refunded_at timestamptz,
  add column if not exists shipping_address_id uuid references public.shipping_addresses(id) on delete set null,
  add column if not exists shipping_snapshot jsonb not null default '{}'::jsonb;

-- 1. 升级 create_chat_price_offer：
--    - 买家发起开价：强制从买家钱包扣除并由平台冻结协商总价 + 校验收货地址
--    - 商家发起报价：校验商家当前库存充足（待买家预付冻结后再由商家确认接单）
drop function if exists public.create_chat_price_offer(uuid, uuid, uuid, integer, numeric, text, boolean);

create or replace function public.create_chat_price_offer(
  p_conversation_id uuid,
  p_product_id uuid,
  p_variant_id uuid default null,
  p_quantity integer default 1,
  p_offered_unit_price_myr numeric default 0,
  p_note text default '',
  p_as_merchant boolean default false,
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb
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
  v_available_stock integer := 0;
  v_proposer_side text;
  v_sender_role public.user_role;
  v_original_price numeric(12,2);
  v_offered_price numeric(12,2);
  v_qty integer;
  v_escrow_total numeric(12,2) := 0;
  v_escrow_status text := 'unpaid';
  v_variant_label text := '';
  v_image_url text := '';
  v_clean_note text := left(trim(coalesce(p_note, '')), 200);
  v_wallet public.wallets%rowtype;
  v_addr public.shipping_addresses%rowtype;
  v_resolved_addr_id uuid := p_address_id;
  v_resolved_ship jsonb := coalesce(p_shipping_snapshot, '{}'::jsonb);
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
    v_available_stock := coalesce(v_variant.stock_qty, 0);
    v_variant_label := trim(coalesce(v_variant.option_name, '') || ': ' || coalesce(v_variant.option_value, ''));
    v_image_url := coalesce(nullif(trim(coalesce(v_variant.image_url, '')), ''), '');
  else
    v_original_price := round(v_product.price_myr::numeric, 2);
    v_available_stock := coalesce(v_product.stock_qty, 0);
  end if;

  if v_image_url = '' then
    select pi.image_url into v_image_url
    from public.product_images pi
    where pi.product_id = v_product.id
    order by pi.is_primary desc, pi.sort_order asc
    limit 1;
    v_image_url := coalesce(v_image_url, '');
  end if;

  if v_proposer_side = 'merchant' then
    if v_available_stock < v_qty then
      raise exception '当前店铺现货库存不足（仅剩 % 件，无法发起 % 件报价），请先补充库存后再向买家报价', v_available_stock, v_qty;
    end if;
    v_escrow_total := 0;
    v_escrow_status := 'unpaid';
    v_resolved_addr_id := null;
    v_resolved_ship := '{}'::jsonb;
  else
    -- 买家发起开价：必须提供/解析收货地址，并先支付冻结协商总价
    if coalesce(v_resolved_ship->>'recipient_name', '') = '' or coalesce(v_resolved_ship->>'postcode', '') !~ '^\d{5}$' then
      if v_resolved_addr_id is not null then
        select * into v_addr
        from public.shipping_addresses
        where id = v_resolved_addr_id and buyer_id = v_conv.buyer_id;
      else
        select * into v_addr
        from public.shipping_addresses
        where buyer_id = v_conv.buyer_id
        order by is_default desc, created_at desc
        limit 1;
      end if;

      if v_addr.id is not null then
        v_resolved_addr_id := v_addr.id;
        v_resolved_ship := jsonb_build_object(
          'recipient_name', v_addr.recipient_name,
          'phone', v_addr.phone,
          'address_line_1', v_addr.address_line_1,
          'address_line_2', coalesce(v_addr.address_line_2, ''),
          'postcode', v_addr.postcode,
          'city', v_addr.city,
          'state', coalesce(v_addr.state, '')
        );
      end if;
    end if;

    if coalesce(v_resolved_ship->>'recipient_name', '') = '' or coalesce(v_resolved_ship->>'address_line_1', '') = '' or coalesce(v_resolved_ship->>'postcode', '') !~ '^\d{5}$' then
      raise exception '请先选择或填写完整的收货地址（含 5 位数字邮编）后再支付冻结开价';
    end if;

    v_escrow_total := round((v_offered_price * v_qty)::numeric, 2);
    v_escrow_status := 'frozen';

    insert into public.wallets (user_id) values (v_conv.buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_conv.buyer_id for update;

    if v_wallet.balance_myr < v_escrow_total then
      raise exception '钱包可用余额不足（当前可用 RM %，本次开价需先由平台冻结订货金额 RM %），请先充值后再发起开价', v_wallet.balance_myr, v_escrow_total;
    end if;

    update public.wallets
    set
      balance_myr = balance_myr - v_escrow_total,
      frozen_myr = frozen_myr + v_escrow_total
    where id = v_wallet.id
    returning * into v_wallet;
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
    status,
    escrow_amount_myr,
    escrow_status,
    escrow_paid_at,
    shipping_address_id,
    shipping_snapshot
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
    'pending',
    v_escrow_total,
    v_escrow_status,
    case when v_escrow_status = 'frozen' then now() else null end,
    v_resolved_addr_id,
    v_resolved_ship
  )
  returning * into v_offer;

  if v_escrow_status = 'frozen' then
    insert into public.wallet_transactions (
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_conv.buyer_id,
      'recharge',
      'freeze',
      -v_escrow_total,
      v_wallet.balance_myr,
      'chat_offer',
      v_offer.id,
      '协商开价货款平台冻结：' || left(v_product.name, 40) || ' (' || v_qty || '件 × RM ' || trim(to_char(v_offered_price, 'FM999999990.00')) || ')',
      v_uid
    );
  end if;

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
    'escrow_amount_myr', v_offer.escrow_amount_myr,
    'escrow_status', v_offer.escrow_status,
    'note', v_offer.note
  );

  v_headline := case
    when v_proposer_side = 'buyer' then '【买家已预付冻结开价】'
    else '【商家报价】'
  end
    || left(v_offer.product_name_snapshot, 44)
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

revoke all on function public.create_chat_price_offer(uuid, uuid, uuid, integer, numeric, text, boolean, uuid, jsonb) from public;
grant execute on function public.create_chat_price_offer(uuid, uuid, uuid, integer, numeric, text, boolean, uuid, jsonb) to authenticated;

-- 2. 买家对「商家报价」预付冻结货款 RPC：
--    买家支付协商订货价并由平台冻结资金 -> 等待商家确认库存并点击同意接单（若商家拒绝则原路退还冻结资金）
create or replace function public.buyer_pay_and_freeze_offer(
  p_offer_id uuid,
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb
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
  v_offer public.chat_price_offers%rowtype;
  v_wallet public.wallets%rowtype;
  v_addr public.shipping_addresses%rowtype;
  v_resolved_addr_id uuid := p_address_id;
  v_resolved_ship jsonb := coalesce(p_shipping_snapshot, '{}'::jsonb);
  v_escrow_total numeric(12,2);
begin
  if v_uid is null then
    raise exception '请先登录后再支付冻结协商货款';
  end if;

  select role, account_status into v_role, v_status
  from public.profiles where id = v_uid;

  if v_status is distinct from 'active' then
    raise exception '当前账号状态不可支付';
  end if;

  if v_role = 'merchant' then
    raise exception '权限隔离：商家账号不可作为买家支付商城协商订单';
  end if;

  select * into v_offer
  from public.chat_price_offers
  where id = p_offer_id
  for update;

  if not found then
    raise exception '报价单不存在';
  end if;

  if v_offer.buyer_id <> v_uid then
    raise exception '仅该报价单对应的买家本人可支付冻结货款';
  end if;

  if v_offer.status <> 'pending' then
    raise exception '该报价单当前状态为 %，无法支付冻结', v_offer.status;
  end if;

  if v_offer.escrow_status = 'frozen' then
    raise exception '该报价单货款已由平台冻结，请等待商家确认接单';
  end if;

  if coalesce(v_resolved_ship->>'recipient_name', '') = '' or coalesce(v_resolved_ship->>'postcode', '') !~ '^\d{5}$' then
    if v_resolved_addr_id is not null then
      select * into v_addr
      from public.shipping_addresses
      where id = v_resolved_addr_id and buyer_id = v_uid;
    else
      select * into v_addr
      from public.shipping_addresses
      where buyer_id = v_uid
      order by is_default desc, created_at desc
      limit 1;
    end if;

    if v_addr.id is not null then
      v_resolved_addr_id := v_addr.id;
      v_resolved_ship := jsonb_build_object(
        'recipient_name', v_addr.recipient_name,
        'phone', v_addr.phone,
        'address_line_1', v_addr.address_line_1,
        'address_line_2', coalesce(v_addr.address_line_2, ''),
        'postcode', v_addr.postcode,
        'city', v_addr.city,
        'state', coalesce(v_addr.state, '')
      );
    end if;
  end if;

  if coalesce(v_resolved_ship->>'recipient_name', '') = '' or coalesce(v_resolved_ship->>'address_line_1', '') = '' or coalesce(v_resolved_ship->>'postcode', '') !~ '^\d{5}$' then
    raise exception '请先选择或填写完整的收货地址（含 5 位数字邮编）后再支付冻结';
  end if;

  v_escrow_total := round((v_offer.offered_unit_price_myr * v_offer.quantity)::numeric, 2);

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_uid for update;

  if v_wallet.balance_myr < v_escrow_total then
    raise exception '钱包可用余额不足（当前可用 RM %，需冻结托管货款 RM %），请先充值后再支付', v_wallet.balance_myr, v_escrow_total;
  end if;

  update public.wallets
  set
    balance_myr = balance_myr - v_escrow_total,
    frozen_myr = frozen_myr + v_escrow_total
  where id = v_wallet.id
  returning * into v_wallet;

  update public.chat_price_offers
  set
    proposer_side = 'buyer',
    escrow_amount_myr = v_escrow_total,
    escrow_status = 'frozen',
    escrow_paid_at = now(),
    shipping_address_id = v_resolved_addr_id,
    shipping_snapshot = v_resolved_ship
  where id = v_offer.id
  returning * into v_offer;

  insert into public.wallet_transactions (
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_uid,
    'recharge',
    'freeze',
    -v_escrow_total,
    v_wallet.balance_myr,
    'chat_offer',
    v_offer.id,
    '协商报价货款平台冻结：' || left(v_offer.product_name_snapshot, 40) || ' (' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00')) || ')',
    v_uid
  );

  insert into public.support_messages (conversation_id, sender_id, sender_role, body)
  values (
    v_offer.conversation_id,
    v_uid,
    v_role,
    '🔒 买家已预付并由平台冻结协商货款 RM ' || trim(to_char(v_escrow_total, 'FM999999990.00'))
      || '（' || left(v_offer.product_name_snapshot, 42) || ' · ' || v_offer.quantity || '件 × RM '
      || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
      || '），请商家确认库存充足后点击「同意接单」生成托管订单！'
  );

  return jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
end;
$$;

revoke all on function public.buyer_pay_and_freeze_offer(uuid, uuid, jsonb) from public;
grant execute on function public.buyer_pay_and_freeze_offer(uuid, uuid, jsonb) to authenticated;

-- 3. 升级 respond_chat_price_offer：
--    - accept：仅商家（或代回复超管）在买家已预付冻结资金后执行；强校验卖家库存 >= 协商数量，
--              通过后原子扣减库存并直接生成已付款托管订单（买家确认收货 delivered 后才结算下放给卖家！）
--    - reject / cancel：若存在平台冻结资金，立即原子全额返还给买家钱包并写入解冻流水！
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
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_has_variant boolean := false;
  v_available_stock integer := 0;
  v_item_weight_grams integer := 500;
  v_actor_side text;
  v_sender_role public.user_role;
  v_wallet public.wallets%rowtype;
  v_addr public.shipping_addresses%rowtype;
  v_ship jsonb;
  v_escrow numeric(12,2);
  v_order_id uuid;
  v_order_number text;
  v_payment_ref text;
  v_order_notes text;
  v_notice_body text;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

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

  -- REJECT or CANCEL: atomically refund any platform-frozen escrow to buyer wallet
  if p_action in ('reject', 'cancel') then
    if p_action = 'cancel' and v_actor_side <> v_offer.proposer_side then
      raise exception '仅发起方本人可撤回开价';
    end if;
    if p_action = 'reject' and v_actor_side = v_offer.proposer_side then
      raise exception '请使用撤回功能取消自己发起的开价';
    end if;

    v_escrow := coalesce(v_offer.escrow_amount_myr, 0);

    if v_offer.escrow_status = 'frozen' and v_escrow > 0 then
      insert into public.wallets (user_id) values (v_offer.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_offer.buyer_id for update;

      update public.wallets
      set
        frozen_myr = greatest(0, frozen_myr - v_escrow),
        balance_myr = balance_myr + v_escrow
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_offer.buyer_id,
        'recharge',
        'unfreeze',
        v_escrow,
        v_wallet.balance_myr,
        'chat_offer',
        v_offer.id,
        case when p_action = 'reject'
          then '商家拒绝协商开价，平台返还冻结货款：' || left(v_offer.product_name_snapshot, 40)
          else '买家撤回协商开价，平台返还冻结货款：' || left(v_offer.product_name_snapshot, 40)
        end,
        v_uid
      );
    end if;

    update public.chat_price_offers
    set
      status = case when p_action = 'reject' then 'rejected' else 'cancelled' end,
      escrow_status = case when v_offer.escrow_status = 'frozen' then 'refunded' else v_offer.escrow_status end,
      escrow_refunded_at = case when v_offer.escrow_status = 'frozen' then now() else v_offer.escrow_refunded_at end,
      responded_by = v_uid,
      responded_at = now()
    where id = v_offer.id
    returning * into v_offer;

    if v_offer.escrow_status = 'refunded' then
      v_notice_body := case when p_action = 'reject'
        then '❌ 商家不同意该协商开价，平台已将冻结的 RM ' || trim(to_char(v_escrow, 'FM999999990.00')) || ' 全额返还至买家钱包！'
        else '↩️ 买家已撤回该协商开价，平台已将冻结的 RM ' || trim(to_char(v_escrow, 'FM999999990.00')) || ' 全额返还至买家钱包！'
      end;
    else
      v_notice_body := case when p_action = 'reject'
        then '❌ ' || (case when v_actor_side = 'merchant' then '商家' else '买家' end) || '暂未接受该报价（' || left(v_offer.product_name_snapshot, 40) || '），双方可继续沟通或发起新的开价。'
        else '↩️ ' || (case when v_actor_side = 'merchant' then '商家' else '买家' end) || '已撤回对「' || left(v_offer.product_name_snapshot, 40) || '」的报价。'
      end;
    end if;

    insert into public.support_messages (conversation_id, sender_id, sender_role, body)
    values (v_offer.conversation_id, v_uid, v_sender_role, v_notice_body);

    return jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
  end if;

  -- ACCEPT: Merchant confirms buyer-funded offer -> MUST verify sufficient stock -> create escrowed order!
  if v_actor_side <> 'merchant' then
    raise exception '买家请先点击「支付并冻结货款」确认价格，再由商家确认库存接单';
  end if;

  if v_offer.escrow_status <> 'frozen' or coalesce(v_offer.escrow_amount_myr, 0) <= 0 then
    raise exception '买家尚未支付并冻结协商货款，须等待买家先支付冻结后商家才能同意接单';
  end if;

  if v_merchant.status <> 'active' then
    raise exception '当前店铺状态不可接单';
  end if;

  select * into v_product
  from public.products
  where id = v_offer.product_id and merchant_id = v_offer.merchant_id
  for update;

  if not found or v_product.status <> 'active' then
    raise exception '该商品已下架，无法同意协商接单';
  end if;

  if v_offer.variant_id is not null then
    select * into v_variant
    from public.product_variants
    where id = v_offer.variant_id and product_id = v_product.id
    for update;

    if not found or v_variant.is_active = false then
      raise exception '该商品对应规格已下架，无法同意接单';
    end if;
    v_has_variant := true;
    v_available_stock := coalesce(v_variant.stock_qty, 0);
    v_item_weight_grams := coalesce(v_variant.weight_grams, v_product.weight_grams, 500);
  else
    v_available_stock := coalesce(v_product.stock_qty, 0);
    v_item_weight_grams := coalesce(v_product.weight_grams, 500);
  end if;

  if v_available_stock < v_offer.quantity then
    raise exception '店铺现货库存不足，无法同意协商接单！（当前仅剩 % 件，协商数量 % 件，请先前往选品库补货至足够数量后再同意）', v_available_stock, v_offer.quantity;
  end if;

  v_escrow := round(v_offer.escrow_amount_myr::numeric, 2);

  -- Resolve shipping snapshot
  v_ship := coalesce(v_offer.shipping_snapshot, '{}'::jsonb);
  if coalesce(v_ship->>'recipient_name', '') = '' then
    select * into v_addr
    from public.shipping_addresses
    where buyer_id = v_offer.buyer_id
    order by is_default desc, created_at desc
    limit 1;
    if v_addr.id is not null then
      v_ship := jsonb_build_object(
        'recipient_name', v_addr.recipient_name,
        'phone', v_addr.phone,
        'address_line_1', v_addr.address_line_1,
        'address_line_2', coalesce(v_addr.address_line_2, ''),
        'postcode', v_addr.postcode,
        'city', v_addr.city,
        'state', coalesce(v_addr.state, '')
      );
    else
      v_ship := jsonb_build_object('recipient_name', '买家', 'postcode', '50000', 'city', '', 'state', '');
    end if;
  end if;

  -- Transfer buyer's frozen escrow into paid escrowed order (funds stay held by platform until delivered!)
  select * into v_wallet from public.wallets where user_id = v_offer.buyer_id for update;
  if not found or v_wallet.frozen_myr < v_escrow then
    raise exception '买家平台冻结资金校验异常，无法接单';
  end if;

  v_order_number := 'MY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_order_notes := trim(
    '[协商成交·平台托管：' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
    || '（原价 RM ' || trim(to_char(v_offer.original_unit_price_myr, 'FM999999990.00')) || '）]'
    || case when trim(coalesce(v_offer.note, '')) <> '' then ' ' || trim(v_offer.note) else '' end
  );

  insert into public.orders (
    order_number, buyer_id, merchant_id, agent_team_id, shipping_address_id,
    shipping_snapshot, payment_method, payment_status, order_status,
    subtotal_myr, shipping_fee_myr, discount_myr, voucher_code, total_myr,
    notes, courier_code, courier_name, total_weight_grams
  )
  values (
    v_order_number,
    v_offer.buyer_id,
    v_merchant.id,
    v_merchant.agent_team_id,
    v_offer.shipping_address_id,
    v_ship,
    'wallet',
    'paid',
    'paid',
    v_escrow,
    0,
    0,
    null,
    v_escrow,
    v_order_notes,
    'poslaju',
    'Pos Laju',
    greatest(1, v_item_weight_grams) * v_offer.quantity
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
    v_escrow
  );

  -- Deduct merchant stock & update sales count
  if v_has_variant then
    update public.product_variants
    set stock_qty = greatest(0, stock_qty - v_offer.quantity)
    where id = v_variant.id;
  end if;

  update public.products
  set
    stock_qty = greatest(0, stock_qty - v_offer.quantity),
    actual_sold_count = actual_sold_count + v_offer.quantity,
    sold_count = actual_sold_count + v_offer.quantity
  where id = v_product.id;

  -- Update buyer wallet frozen -> spent (no double deduction of balance_myr!)
  update public.wallets
  set
    frozen_myr = greatest(0, frozen_myr - v_escrow),
    total_spent_myr = total_spent_myr + v_escrow
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_offer.buyer_id,
    'recharge',
    'purchase',
    -v_escrow,
    v_wallet.balance_myr,
    'order',
    v_order_id,
    '商家同意协商接单，平台冻结货款转入托管订单（确认收货后放款）：' || v_order_number,
    v_uid
  );

  v_payment_ref := 'PAY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.payment_transactions (
    payment_ref, buyer_id, order_ids, payment_method, amount_myr, status, gateway_provider
  )
  values (
    v_payment_ref,
    v_offer.buyer_id,
    array[v_order_id],
    'wallet',
    v_escrow,
    'paid',
    'MYYouPin Escrow Wallet'
  );

  -- Create pending order_financials record (payout stays HELD by platform until buyer confirms delivery!)
  perform public.sync_order_financial_record(v_order_id);

  update public.chat_price_offers
  set
    status = 'ordered',
    escrow_status = 'released_to_order',
    order_id = v_order_id,
    responded_by = v_uid,
    responded_at = now()
  where id = v_offer.id
  returning * into v_offer;

  v_notice_body := '✅ 商家已确认库存并同意协商接单！正式订单 ' || v_order_number
    || ' 已生成（' || v_offer.quantity || '件 × RM ' || trim(to_char(v_offer.offered_unit_price_myr, 'FM999999990.00'))
    || ' = RM ' || trim(to_char(v_escrow, 'FM999999990.00'))
    || '），货款由平台托管，待买家确认收货/订单完成后自动下放给商家。';

  insert into public.support_messages (conversation_id, sender_id, sender_role, body)
  values (v_offer.conversation_id, v_uid, v_sender_role, v_notice_body);

  return jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'order_id', v_order_id,
    'order_number', v_order_number,
    'payment_ref', v_payment_ref
  );
end;
$$;

revoke all on function public.respond_chat_price_offer(uuid, text, boolean) from public;
grant execute on function public.respond_chat_price_offer(uuid, text, boolean) to authenticated;

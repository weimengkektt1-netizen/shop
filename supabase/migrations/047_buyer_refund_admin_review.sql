-- ============================================================================
-- 大马优品 MYYouPin · 047:
--   买家下单后在订单页申请退款（附理由）并直接提交给网站管理员审核：
--   1. 升级 submit_after_sales_request：支持 p_direct_to_admin（默认 true），
--      校验退款理由必填，直接写入 status = 'disputed_admin'（待管理员审核）并通知所有管理员
--   2. 升级 execute_after_sales_refund：兼容双钱包结构（买家退回 recharge 钱包，
--      已结算订单优先冲销商家 earnings_balance_myr），未发货订单同步回退库存
--   3. 升级 admin_resolve_after_sales：管理员审核通过/驳回后自动通知买家
-- ============================================================================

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
  v_item record;
  v_fin_id uuid := null;
  v_fin_status text := null;
  v_fin_net numeric(12,2) := 0;
  v_wallet public.wallets%rowtype;
  v_amount numeric(12,2);
  v_merch_owner_id uuid;
  v_merch_wallet public.wallets%rowtype;
begin
  perform set_config('app.allow_order_mutation', 'true', true);
  perform set_config('app.allow_actual_sales_sync', 'true', true);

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
      raise exception '该订单已完成商家结算打款，请联系网站管理员发起审核扣回退款';
    end if;

    select owner_id into v_merch_owner_id from public.merchants where id = v_order.merchant_id;
    if v_merch_owner_id is not null and v_fin_net > 0 then
      insert into public.wallets (user_id) values (v_merch_owner_id) on conflict (user_id) do nothing;
      select * into v_merch_wallet from public.wallets where user_id = v_merch_owner_id for update;
      if coalesce(v_merch_wallet.earnings_balance_myr, 0) >= v_fin_net then
        update public.wallets
        set earnings_balance_myr = earnings_balance_myr - v_fin_net
        where id = v_merch_wallet.id
        returning * into v_merch_wallet;

        insert into public.wallet_transactions (
          user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
        )
        values (
          v_merch_owner_id, 'earnings', 'admin_debit', -v_fin_net, v_merch_wallet.earnings_balance_myr, 'after_sales', v_order.id,
          '售后审核退款冲销已结算货款 (' || p_rma_number || ')', p_actor_id
        );
      elsif coalesce(v_merch_wallet.balance_myr, 0) >= v_fin_net then
        update public.wallets
        set balance_myr = balance_myr - v_fin_net
        where id = v_merch_wallet.id
        returning * into v_merch_wallet;

        insert into public.wallet_transactions (
          user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
        )
        values (
          v_merch_owner_id, 'recharge', 'admin_debit', -v_fin_net, v_merch_wallet.balance_myr, 'after_sales', v_order.id,
          '售后审核退款冲销已结算货款 (' || p_rma_number || ')', p_actor_id
        );
      end if;
    end if;
  end if;

  -- 未发货订单退款时自动回退库存与销量
  if v_order.order_status in ('paid', 'processing') then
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
  end if;

  insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;

  update public.wallets
  set balance_myr = balance_myr + v_amount,
      total_spent_myr = greatest(0, total_spent_myr - v_amount)
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_order.buyer_id, 'recharge', 'refund', v_amount, v_wallet.balance_myr, 'after_sales', v_order.id,
    '订单退款审核通过入账 (' || p_rma_number || ' · 订单 ' || v_order.order_number || ')', p_actor_id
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

drop function if exists public.submit_after_sales_request(uuid, text, text, text, numeric, jsonb);
drop function if exists public.submit_after_sales_request(uuid, text, text, text, numeric, jsonb, boolean);

create or replace function public.submit_after_sales_request(
  p_order_id uuid,
  p_request_type text,
  p_reason text,
  p_description text default '',
  p_requested_amount_myr numeric default null,
  p_evidence_urls jsonb default '[]'::jsonb,
  p_direct_to_admin boolean default true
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
  v_clean_reason text := trim(coalesce(p_reason, ''));
  v_clean_desc text := trim(coalesce(p_description, ''));
  v_init_status text;
  v_admin_rec record;
  v_merch_owner uuid;
begin
  if v_uid is null then raise exception '请先登录后再申请退款/售后'; end if;

  if v_clean_reason = '' then
    raise exception '请填写申请退款理由';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.buyer_id <> v_uid then
    raise exception '无权对该订单发起退款申请';
  end if;

  if v_order.order_status not in ('paid', 'processing', 'shipped', 'delivered') then
    raise exception '当前订单状态（%）不可申请退款', v_order.order_status;
  end if;

  select id into v_existing
  from public.after_sales_requests
  where order_id = p_order_id
    and status in ('pending_merchant', 'approved_return', 'disputed_admin')
  limit 1;
  if found then
    raise exception '该订单已有正在审核中的退款/售后申请，请勿重复提交';
  end if;

  v_req_amt := least(coalesce(p_requested_amount_myr, v_order.total_myr), v_order.total_myr);
  if p_request_type <> 'exchange' and v_req_amt <= 0 then
    raise exception '申请退款金额必须大于 0';
  end if;

  v_init_status := case when coalesce(p_direct_to_admin, true) then 'disputed_admin' else 'pending_merchant' end;
  v_rma := 'RMA-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.after_sales_requests (
    rma_number, order_id, buyer_id, merchant_id, agent_team_id,
    request_type, status, reason, description, evidence_urls, requested_amount_myr
  )
  values (
    v_rma, v_order.id, v_uid, v_order.merchant_id, v_order.agent_team_id,
    p_request_type, v_init_status, v_clean_reason, v_clean_desc,
    coalesce(p_evidence_urls, '[]'::jsonb), case when p_request_type = 'exchange' then 0 else v_req_amt end
  )
  returning * into v_row;

  -- 通知所有活跃超级管理员审核
  if v_init_status = 'disputed_admin' then
    for v_admin_rec in
      select id from public.profiles
      where role = 'super_admin' and account_status = 'active'
      limit 15
    loop
      perform public.create_notification(
        v_admin_rec.id,
        'after_sales',
        '新买家退款审核申请：' || v_order.order_number,
        '申请退款 RM ' || v_req_amt || ' · 理由：' || left(v_clean_reason || case when v_clean_desc <> '' then '（' || v_clean_desc || '）' else '' end, 90),
        '/admin/after-sales'
      );
    end loop;
  end if;

  -- 同时知会对应商家
  select owner_id into v_merch_owner from public.merchants where id = v_order.merchant_id;
  if v_merch_owner is not null then
    perform public.create_notification(
      v_merch_owner,
      'after_sales',
      '买家发起退款申请：' || v_order.order_number,
      '申请单号 ' || v_rma || ' · 理由：' || left(v_clean_reason, 70),
      '/merchant/after-sales'
    );
  end if;

  return jsonb_build_object('success', true, 'id', v_row.id, 'rma_number', v_row.rma_number, 'status', v_row.status);
end;
$$;

revoke all on function public.submit_after_sales_request(uuid, text, text, text, numeric, jsonb, boolean) from public;
grant execute on function public.submit_after_sales_request(uuid, text, text, text, numeric, jsonb, boolean) to authenticated;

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
  v_order_no text;
  v_refunded numeric(12,2) := 0;
  v_next_status text;
  v_note text := coalesce(trim(p_note), '');
begin
  if public.get_my_role() <> 'super_admin' then
    raise exception '仅网站超级管理员可执行平台审核退款';
  end if;

  select * into v_req from public.after_sales_requests where id = p_request_id for update;
  if not found then raise exception '售后/退款申请不存在'; end if;
  if v_req.status in ('resolved_refunded', 'cancelled') then
    raise exception '该申请已完成退款或已撤销';
  end if;

  select order_number into v_order_no from public.orders where id = v_req.order_id;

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
    raise exception '无效审核操作: %', p_decision;
  end if;

  update public.after_sales_requests
  set status = v_next_status,
      approved_amount_myr = case when v_next_status = 'resolved_refunded' then v_refunded else approved_amount_myr end,
      admin_note = v_note,
      reviewed_by = v_uid
  where id = v_req.id;

  -- 通知买家审核结果
  if v_next_status = 'resolved_refunded' then
    perform public.create_notification(
      v_req.buyer_id,
      'after_sales',
      '退款申请已审核通过：' || coalesce(v_order_no, v_req.rma_number),
      '已退款 RM ' || v_refunded || ' 至您的钱包余额。' || case when v_note <> '' then ' 管理员备注：' || left(v_note, 60) else '' end,
      '/buyer/after-sales'
    );
  elsif v_next_status = 'resolved_rejected' then
    perform public.create_notification(
      v_req.buyer_id,
      'after_sales',
      '退款申请未通过审核：' || coalesce(v_order_no, v_req.rma_number),
      '管理员审核说明：' || coalesce(nullif(left(v_note, 80), ''), '未满足退款条件，如有疑问请联系客服'),
      '/buyer/after-sales'
    );
  elsif v_next_status = 'resolved_exchanged' then
    perform public.create_notification(
      v_req.buyer_id,
      'after_sales',
      '换货申请已审核通过：' || coalesce(v_order_no, v_req.rma_number),
      coalesce(nullif(left(v_note, 80), ''), '管理员已审核通过换货申请'),
      '/buyer/after-sales'
    );
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_uid,
    'after_sales_arbitration',
    'after_sales_requests',
    v_req.id::text,
    '退款/售后审核 (' || p_decision || ') · ' || v_req.rma_number,
    jsonb_build_object('rma', v_req.rma_number, 'decision', p_decision, 'refunded_myr', v_refunded, 'note', v_note)
  );

  return jsonb_build_object('success', true, 'status', v_next_status, 'refunded_myr', v_refunded);
end;
$$;

revoke all on function public.admin_resolve_after_sales(uuid, text, text, numeric) from public;
grant execute on function public.admin_resolve_after_sales(uuid, text, text, numeric) to authenticated;

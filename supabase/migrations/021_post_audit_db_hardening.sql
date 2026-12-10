-- ============================================================================
-- 大马优品 MYYouPin · 021: 全站代码与数据库深度巡检加固（财务结算修复、SKU库存回退、状态机闭环与RLS加固）
-- 说明：本迁移幂等安全，可直接粘贴至 Supabase SQL Editor 执行，不影响存量数据。
-- ============================================================================

-- 1. 修复 settle_order_financials（修复 020 中代理佣金入账写入不存在钱包字段与非法交易类型的严重缺陷）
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
        v_agent_admin, 'settlement', v_fin.agent_commission_myr, v_wallet.balance_myr,
        'order', p_order_id, '代理团队订单佣金入账：' || v_order.order_number, coalesce(v_actor, v_agent_admin)
      );
    end if;
  end if;

  update public.order_financials
  set settlement_status = 'settled',
      settled_at = now(),
      settled_by = v_actor
  where id = v_fin.id;

  return jsonb_build_object('success', true, 'settlement_status', 'settled');
end;
$$;

revoke all on function public.settle_order_financials(uuid) from public;
grant execute on function public.settle_order_financials(uuid) to authenticated;

-- 2. 加固 merchant_update_order_status：禁止回滚已签收/已退款订单 + 取消时退回多规格 SKU 库存并关闭未付支付单
create or replace function public.merchant_update_order_status(
  p_order_id uuid,
  p_next_status text,
  p_courier_name text default null,
  p_tracking_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merchant_id uuid := public.get_my_merchant_id();
  v_order public.orders%rowtype;
  v_item record;
  v_wallet public.wallets%rowtype;
  v_next_pay text;
  v_next public.order_status := p_next_status::public.order_status;
begin
  perform set_config('app.allow_order_mutation', 'true', true);
  perform set_config('app.allow_actual_sales_sync', 'true', true);

  if v_merchant_id is null then
    raise exception '权限不足：仅入驻商家可处理店铺订单';
  end if;

  select * into v_order from public.orders where id = p_order_id and merchant_id = v_merchant_id for update;
  if not found then
    raise exception '未找到该订单或无权处理其他店铺订单';
  end if;

  if v_order.order_status in ('cancelled', 'delivered') or v_order.payment_status = 'refunded' then
    raise exception '已取消、已签收或已退款的终态订单不可再次修改状态';
  end if;

  if v_order.order_status = 'pending' and v_next not in ('pending', 'cancelled') then
    raise exception '买家尚未完成付款，不可直接备货或发货';
  end if;

  if v_next in ('paid', 'delivered') and v_order.order_status <> v_next then
    raise exception '商家不可自行将未付款设为已付款或跳过买家确认直接设已送达';
  end if;

  if v_next = 'cancelled' then
    if v_order.order_status in ('shipped', 'delivered') then
      raise exception '已发货订单不可直接取消，请走售后退款流程';
    end if;

    for v_item in
      select product_id, variant_id, quantity
      from public.order_items
      where order_id = p_order_id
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

    if v_order.payment_method = 'wallet' and v_order.payment_status = 'paid' then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;
      update public.wallets
      set balance_myr = balance_myr + v_order.total_myr,
          total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        '商家取消订单，原路退回钱包：' || v_order.order_number, auth.uid()
      );
      v_next_pay := 'refunded';
    elsif v_order.payment_status = 'paid' then
      v_next_pay := 'refund_pending';
    else
      v_next_pay := 'cancelled';
    end if;

    update public.orders set order_status = 'cancelled', payment_status = v_next_pay where id = p_order_id;

    update public.payment_transactions
    set status = 'expired',
        failure_reason = coalesce(nullif(failure_reason, ''), '关联订单已被商家取消')
    where p_order_id = any(order_ids)
      and status in ('pending', 'awaiting_verification');
  else
    update public.orders
    set
      order_status = v_next,
      courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
      tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
      shipped_at = case when v_next = 'shipped' and shipped_at is null then now() else shipped_at end
    where id = p_order_id;
  end if;

  perform public.sync_order_financial_record(p_order_id);
  return jsonb_build_object('success', true, 'order_status', v_next);
end;
$$;

revoke all on function public.merchant_update_order_status(uuid, text, text, text) from public;
grant execute on function public.merchant_update_order_status(uuid, text, text, text) to authenticated;

-- 3. 加固 cancel_buyer_order：同步退回多规格 SKU 库存，并使关联的未支付 payment_transactions 失效
create or replace function public.cancel_buyer_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_wallet public.wallets%rowtype;
  v_next_pay text;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

  if auth.uid() is null then raise exception '请先登录'; end if;

  select * into v_order from public.orders where id = p_order_id and buyer_id = auth.uid() for update;
  if not found then raise exception '未找到该订单或无权操作'; end if;

  if v_order.order_status not in ('pending', 'paid') then
    raise exception '商家已开始备货或已发货，当前状态无法直接取消';
  end if;

  for v_item in
    select product_id, variant_id, quantity
    from public.order_items
    where order_id = p_order_id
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

  if v_order.payment_method = 'wallet' and v_order.payment_status = 'paid' then
    insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;
    update public.wallets
    set balance_myr = balance_myr + v_order.total_myr,
        total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
      '买家取消订单，原路退回钱包：' || v_order.order_number, auth.uid()
    );
    v_next_pay := 'refunded';
  elsif v_order.payment_status = 'paid' then
    v_next_pay := 'refund_pending';
  else
    v_next_pay := 'cancelled';
  end if;

  update public.orders set order_status = 'cancelled', payment_status = v_next_pay where id = p_order_id;

  update public.payment_transactions
  set status = 'expired',
      failure_reason = coalesce(nullif(failure_reason, ''), '买家已主动取消关联订单')
  where p_order_id = any(order_ids)
    and status in ('pending', 'awaiting_verification');

  perform public.sync_order_financial_record(p_order_id);
  return jsonb_build_object('success', true, 'order_status', 'cancelled', 'payment_status', v_next_pay);
end;
$$;

revoke all on function public.cancel_buyer_order(uuid) from public;
grant execute on function public.cancel_buyer_order(uuid) to authenticated;

-- 4. 加固 admin_process_order：取消或退款时同步退回多规格 SKU 库存并使未付支付单失效
create or replace function public.admin_process_order(
  p_order_id uuid,
  p_action text,
  p_audit_note text default '',
  p_next_order_status text default null,
  p_courier_name text default null,
  p_tracking_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_audit_note, ''));
  v_next_status public.order_status;
  v_next_pay text;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

  if auth.uid() is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可执行订单审核操作';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '未找到指定订单'; end if;

  if p_action = 'approve' then
    v_next_status := coalesce(
      nullif(trim(coalesce(p_next_order_status, '')), '')::public.order_status,
      v_order.order_status
    );
    if v_order.order_status = 'cancelled' and v_next_status <> 'cancelled' then
      raise exception '已取消订单不可恢复为正常状态';
    end if;
    update public.orders
    set admin_audit_status = 'approved',
        admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid(),
        order_status = v_next_status,
        payment_status = case
          when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status = 'unpaid' then 'paid'
          else payment_status
        end
    where id = p_order_id;

  elsif p_action = 'flag' then
    update public.orders
    set admin_audit_status = 'flagged',
        admin_audit_note = case when v_note <> '' then v_note else '管理员标记风控待查' end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'reject_cancel' then
    if v_order.order_status <> 'cancelled' then
      for v_item in
        select product_id, variant_id, quantity
        from public.order_items
        where order_id = p_order_id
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

    if v_order.payment_method = 'wallet' and v_order.payment_status in ('paid', 'refund_pending') then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;
      update public.wallets
      set balance_myr = balance_myr + v_order.total_myr,
          total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        '管理员驳回订单，退回钱包：' || v_order.order_number, auth.uid()
      );
      v_next_pay := 'refunded';
    elsif v_order.payment_status = 'paid' then
      v_next_pay := 'refund_pending';
    elsif v_order.payment_status = 'refunded' then
      v_next_pay := 'refunded';
    else
      v_next_pay := 'cancelled';
    end if;

    update public.orders
    set order_status = 'cancelled',
        payment_status = v_next_pay,
        admin_audit_status = 'rejected',
        admin_audit_note = case when v_note <> '' then v_note else '管理员审核驳回并取消订单' end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;

    update public.payment_transactions
    set status = 'expired',
        failure_reason = coalesce(nullif(failure_reason, ''), '管理员已驳回取消该订单')
    where p_order_id = any(order_ids)
      and status in ('pending', 'awaiting_verification');

  elsif p_action = 'mark_refunded' then
    if v_order.order_status <> 'cancelled' then
      for v_item in
        select product_id, variant_id, quantity
        from public.order_items
        where order_id = p_order_id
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

    if v_order.payment_method = 'wallet' and v_order.payment_status in ('paid', 'refund_pending') then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;
      update public.wallets
      set balance_myr = balance_myr + v_order.total_myr,
          total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        '管理员确认退款至钱包：' || v_order.order_number, auth.uid()
      );
    end if;

    update public.orders
    set payment_status = 'refunded',
        order_status = 'cancelled',
        admin_audit_status = case when v_order.admin_audit_status = 'pending_review' then 'approved' else v_order.admin_audit_status end,
        admin_audit_note = case when v_note <> '' then v_note else '管理员已确认退款完成' end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'update_status_logistics' then
    v_next_status := coalesce(
      nullif(trim(coalesce(p_next_order_status, '')), '')::public.order_status,
      v_order.order_status
    );
    if v_order.order_status = 'cancelled' and v_next_status <> 'cancelled' then
      raise exception '已取消订单库存已回退，不可直接恢复为非取消状态';
    end if;
    if v_order.order_status <> 'cancelled' and v_next_status = 'cancelled' then
      for v_item in
        select product_id, variant_id, quantity
        from public.order_items
        where order_id = p_order_id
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

      update public.payment_transactions
      set status = 'expired',
          failure_reason = coalesce(nullif(failure_reason, ''), '管理员已取消该订单')
      where p_order_id = any(order_ids)
        and status in ('pending', 'awaiting_verification');
    end if;

    update public.orders
    set order_status = v_next_status,
        payment_status = case
          when v_next_status = 'cancelled' and payment_status = 'paid' then 'refund_pending'
          when v_next_status = 'cancelled' and payment_status <> 'refunded' then 'cancelled'
          else payment_status
        end,
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = case when v_next_status = 'shipped' and shipped_at is null then now() else shipped_at end,
        delivered_at = case when v_next_status = 'delivered' and delivered_at is null then now() else delivered_at end,
        admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;
  else
    raise exception '不支持的操作类型: %', p_action;
  end if;

  perform public.sync_order_financial_record(p_order_id);

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    auth.uid(), 'order_' || p_action, 'order', p_order_id::text,
    '订单处理 (' || p_action || ') · ' || v_order.order_number,
    jsonb_build_object('note', v_note, 'next_status', p_next_order_status)
  );

  return jsonb_build_object('success', true, 'action', p_action);
end;
$$;

revoke all on function public.admin_process_order(uuid, text, text, text, text, text) from public;
grant execute on function public.admin_process_order(uuid, text, text, text, text, text) to authenticated;

-- 5. 加固 pay_pending_transaction_with_wallet 与 submit_payment_proof：严禁对已过期、已退款或含已取消订单的付款单扣款/提交凭证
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
    user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_uid, 'purchase', -v_tx.amount_myr, v_wallet.balance_myr, 'payment', v_tx.id,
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

-- 6. 加固客服消息插入 RLS：已关闭会话禁止再发送消息
drop policy if exists "support_messages_participant_insert" on public.support_messages;
create policy "support_messages_participant_insert"
  on public.support_messages for insert
  with check (
    sender_id = auth.uid()
    and public.can_access_support_conversation(conversation_id)
    and exists (
      select 1
      from public.support_conversations c
      where c.id = conversation_id
        and c.status <> 'closed'
    )
  );

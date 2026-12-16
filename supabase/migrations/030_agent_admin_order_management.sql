-- ============================================================================
-- 大马优品 MYYouPin · 030:
--   授予代理管理员 (agent_admin) 与超级管理员同等完整的「本团队商家订单管理」权限：
--   1. 可审核订单、更新订单与物流状态、标记风控、驳回取消（退库存/退款）、确认退款、
--      一键审核完成订单并下发卖货收益款项至卖家可提现收益钱包。
--   2. 可查看与核验「完全属于本团队订单」的买家收款凭证截图，并可查看本团队下单买家基础资料。
--   3. 严格执行团队级越权防护：代理管理员绝对无法查看或操作其他团队或平台直营商家的订单。
-- 说明：本迁移幂等安全，可直接粘贴至 Supabase SQL Editor 执行。
-- ============================================================================

-- 1. 扩展 payment_transactions SELECT 策略：允许代理管理员查看关联本团队订单的收款流水与凭证截图
drop policy if exists "payment_transactions_select_own_or_admin" on public.payment_transactions;
create policy "payment_transactions_select_own_or_admin"
on public.payment_transactions for select
using (
  buyer_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1
      from public.orders o
      where o.id = any(payment_transactions.order_ids)
        and o.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

-- 2. 扩展 profiles SELECT 策略：允许代理管理员查看向本团队商家下单的买家基础资料（用于订单详情核对）
drop policy if exists "profiles_select_own_or_admin_or_team" on public.profiles;
create policy "profiles_select_own_or_admin_or_team"
on public.profiles for select
using (
  id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and (
      exists (
        select 1 from public.merchants m
        where m.owner_id = profiles.id
          and m.agent_team_id = public.get_my_agent_team_id()
      )
      or exists (
        select 1 from public.orders o
        where o.buyer_id = profiles.id
          and o.agent_team_id = public.get_my_agent_team_id()
      )
    )
  )
);

-- 3. 升级 settle_order_financials：允许超级管理员、系统定时任务，以及代理管理员（仅限本团队订单）执行分账结算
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
  v_role text := public.get_my_role();
  v_my_team_id uuid;
  v_is_system_cron boolean := (current_setting('app.allow_delivery_settlement', true) = 'true');
begin
  if v_actor is null and not v_is_system_cron then
    raise exception '请先登录';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then raise exception '订单不存在'; end if;

  if not v_is_system_cron then
    if v_role = 'super_admin' then
      null;
    elsif v_role = 'agent_admin' then
      v_my_team_id := public.get_my_agent_team_id();
      if v_my_team_id is null or v_order.agent_team_id is distinct from v_my_team_id then
        raise exception '权限不足：代理管理员仅可结算本团队旗下商家的订单';
      end if;
    else
      raise exception '权限不足：仅超级管理员、所属团队代理管理员或确认收货系统流程可执行结算';
    end if;
  end if;

  perform public.sync_order_financial_record(p_order_id);

  select * into v_fin from public.order_financials where order_id = p_order_id for update;
  if v_fin.settlement_status = 'settled' then
    return jsonb_build_object(
      'success', true,
      'already_settled', true,
      'merchant_net_myr', v_fin.merchant_net_myr,
      'agent_commission_myr', v_fin.agent_commission_myr
    );
  end if;

  if v_order.order_status <> 'delivered' or v_order.payment_status <> 'paid' then
    raise exception '仅已送达且已付款的订单才可执行货款与佣金结算';
  end if;

  -- 下发卖家净收益 -> 卖货收益钱包 (earnings_balance_myr，可提现，与进货充值钱包完全独立)
  select owner_id into v_merchant_owner from public.merchants where id = v_fin.merchant_id;
  if v_merchant_owner is not null and v_fin.merchant_net_myr > 0 then
    insert into public.wallets (user_id) values (v_merchant_owner) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_merchant_owner for update;
    update public.wallets
    set
      earnings_balance_myr = earnings_balance_myr + v_fin.merchant_net_myr,
      total_earnings_myr = total_earnings_myr + v_fin.merchant_net_myr
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_merchant_owner, 'earnings', 'settlement', v_fin.merchant_net_myr, v_wallet.earnings_balance_myr,
      'order', p_order_id, '订单卖货收益结算入账（可提现）：' || v_order.order_number, coalesce(v_actor, v_merchant_owner)
    );
  end if;

  -- 下发代理佣金 -> 代理收益钱包 (earnings_balance_myr，可提现)
  if v_fin.agent_team_id is not null and v_fin.agent_commission_myr > 0 then
    select agent_admin_id into v_agent_admin from public.agent_teams where id = v_fin.agent_team_id;
    if v_agent_admin is not null then
      insert into public.wallets (user_id) values (v_agent_admin) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_agent_admin for update;
      update public.wallets
      set
        earnings_balance_myr = earnings_balance_myr + v_fin.agent_commission_myr,
        total_earnings_myr = total_earnings_myr + v_fin.agent_commission_myr
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_agent_admin, 'earnings', 'settlement', v_fin.agent_commission_myr, v_wallet.earnings_balance_myr,
        'order', p_order_id, '代理团队订单佣金入账（可提现）：' || v_order.order_number, coalesce(v_actor, v_agent_admin)
      );
    end if;
  end if;

  update public.order_financials
  set settlement_status = 'settled',
      settled_at = now(),
      settled_by = v_actor
  where id = v_fin.id;

  return jsonb_build_object(
    'success', true,
    'settlement_status', 'settled',
    'merchant_net_myr', v_fin.merchant_net_myr,
    'agent_commission_myr', v_fin.agent_commission_myr
  );
end;
$$;

revoke all on function public.settle_order_financials(uuid) from public;
grant execute on function public.settle_order_financials(uuid) to authenticated;

-- 4. 升级 admin_verify_payment_transaction：允许代理管理员核验「全部关联订单均归属本团队」的收款凭证
create or replace function public.admin_verify_payment_transaction(
  p_payment_id uuid,
  p_decision text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := public.get_my_role();
  v_my_team_id uuid;
  v_tx public.payment_transactions%rowtype;
  v_oid uuid;
  v_note text := trim(coalesce(p_note, ''));
begin
  perform set_config('app.allow_order_mutation', 'true', true);

  if v_actor is null or v_role not in ('super_admin', 'agent_admin') then
    raise exception '权限不足：仅超级管理员或所属团队代理管理员可核验付款凭证';
  end if;
  if p_decision not in ('paid', 'failed') then
    raise exception '无效的核验结果';
  end if;

  select * into v_tx from public.payment_transactions where id = p_payment_id for update;
  if not found then raise exception '未找到该支付流水'; end if;
  if v_tx.status = 'paid' then raise exception '该支付单已入账，不可重复核销'; end if;

  if v_role = 'agent_admin' then
    v_my_team_id := public.get_my_agent_team_id();
    if v_my_team_id is null or array_length(v_tx.order_ids, 1) is null then
      raise exception '权限不足：无法确认该收款单归属团队';
    end if;
    if not exists (
      select 1 from public.orders o
      where o.id = any(v_tx.order_ids)
        and o.agent_team_id = v_my_team_id
    ) then
      raise exception '权限不足：代理管理员仅可核验本团队商家订单的付款凭证';
    end if;
    if exists (
      select 1 from public.orders o
      where o.id = any(v_tx.order_ids)
        and o.agent_team_id is distinct from v_my_team_id
    ) then
      raise exception '该合并收款单包含其他团队商家订单，请由超级管理员统一核验';
    end if;
  end if;

  if p_decision = 'paid' then
    update public.payment_transactions
    set status = 'paid', verified_by = v_actor, verified_at = now(), failure_reason = ''
    where id = v_tx.id;

    foreach v_oid in array v_tx.order_ids loop
      update public.orders
      set payment_status = 'paid',
          order_status = case when order_status = 'pending' then 'paid' else order_status end
      where id = v_oid;
      perform public.sync_order_financial_record(v_oid);
    end loop;
  else
    update public.payment_transactions
    set status = 'failed', verified_by = v_actor, verified_at = now(),
        failure_reason = case when v_note <> '' then v_note else '未查到对应收款凭证' end
    where id = v_tx.id;
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_actor, 'payment_verify_' || p_decision, 'payment_transaction', v_tx.id::text,
    '支付核验 (' || p_decision || ') · ' || v_tx.payment_ref || ' · RM ' || v_tx.amount_myr,
    jsonb_build_object('note', v_note, 'actor_role', v_role)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_verify_payment_transaction(uuid, text, text) from public;
grant execute on function public.admin_verify_payment_transaction(uuid, text, text) to authenticated;

-- 5. 升级 admin_process_order：授予代理管理员与超级管理员同等完整的本团队订单审核、改态、物流与下发款项权限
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
  v_actor uuid := auth.uid();
  v_role text := public.get_my_role();
  v_my_team_id uuid;
  v_order public.orders%rowtype;
  v_item record;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_audit_note, ''));
  v_next_status public.order_status;
  v_next_pay text;
  v_settle_res jsonb := null;
  v_actor_label text;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

  if v_actor is null or v_role not in ('super_admin', 'agent_admin') then
    raise exception '权限不足：仅超级管理员或所属团队代理管理员可执行订单审核与管理操作';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '未找到指定订单'; end if;

  if v_role = 'agent_admin' then
    v_my_team_id := public.get_my_agent_team_id();
    if v_my_team_id is null or v_order.agent_team_id is distinct from v_my_team_id then
      raise exception '权限不足：代理管理员仅可管理本团队旗下商家的订单';
    end if;
    v_actor_label := '代理管理员';
  else
    v_actor_label := '管理员';
  end if;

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
        admin_audited_by = v_actor,
        order_status = v_next_status,
        payment_status = case
          when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status in ('unpaid', 'cod_pending') then 'paid'
          else payment_status
        end,
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = case when v_next_status in ('shipped', 'delivered') and shipped_at is null then now() else shipped_at end,
        delivered_at = case when v_next_status = 'delivered' and delivered_at is null then now() else delivered_at end
    where id = p_order_id;

    if v_next_status in ('paid', 'processing', 'shipped', 'delivered') then
      update public.payment_transactions pt
      set status = 'paid', verified_by = coalesce(verified_by, v_actor), verified_at = coalesce(verified_at, now())
      where p_order_id = any(pt.order_ids)
        and pt.status in ('pending', 'awaiting_verification')
        and (
          v_role = 'super_admin'
          or not exists (
            select 1 from public.orders o2
            where o2.id = any(pt.order_ids)
              and o2.agent_team_id is distinct from v_my_team_id
          )
        );
    end if;

  elsif p_action = 'complete_and_settle' then
    if v_order.order_status = 'cancelled' or v_order.payment_status = 'refunded' then
      raise exception '已取消或已退款订单不可完成结算下发款项';
    end if;

    update public.orders
    set admin_audit_status = 'approved',
        admin_audit_note = case when v_note <> '' then v_note else coalesce(nullif(admin_audit_note, ''), v_actor_label || '审核完成订单并下发款项至卖家收益钱包') end,
        admin_audited_at = now(),
        admin_audited_by = v_actor,
        order_status = 'delivered',
        payment_status = 'paid',
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = coalesce(shipped_at, now()),
        delivered_at = coalesce(delivered_at, now())
    where id = p_order_id;

    update public.payment_transactions pt
    set status = 'paid', verified_by = coalesce(verified_by, v_actor), verified_at = coalesce(verified_at, now())
    where p_order_id = any(pt.order_ids)
      and pt.status in ('pending', 'awaiting_verification')
      and (
        v_role = 'super_admin'
        or not exists (
          select 1 from public.orders o2
          where o2.id = any(pt.order_ids)
            and o2.agent_team_id is distinct from v_my_team_id
        )
      );

    perform public.sync_order_financial_record(p_order_id);
    v_settle_res := public.settle_order_financials(p_order_id);

  elsif p_action = 'flag' then
    update public.orders
    set admin_audit_status = 'flagged',
        admin_audit_note = case when v_note <> '' then v_note else v_actor_label || '标记风控待查' end,
        admin_audited_at = now(),
        admin_audited_by = v_actor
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
        user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'recharge', 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        v_actor_label || '驳回订单，退回钱包：' || v_order.order_number, v_actor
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
        admin_audit_note = case when v_note <> '' then v_note else v_actor_label || '审核驳回并取消订单' end,
        admin_audited_at = now(),
        admin_audited_by = v_actor
    where id = p_order_id;

    update public.payment_transactions pt
    set status = 'expired',
        failure_reason = coalesce(nullif(failure_reason, ''), v_actor_label || '已驳回取消该订单')
    where p_order_id = any(pt.order_ids)
      and pt.status in ('pending', 'awaiting_verification')
      and (
        v_role = 'super_admin'
        or not exists (
          select 1 from public.orders o2
          where o2.id = any(pt.order_ids)
            and o2.agent_team_id is distinct from v_my_team_id
        )
      );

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
        user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'recharge', 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        v_actor_label || '确认退款至钱包：' || v_order.order_number, v_actor
      );
    end if;

    update public.orders
    set payment_status = 'refunded',
        order_status = 'cancelled',
        admin_audit_status = case when v_order.admin_audit_status = 'pending_review' then 'approved' else v_order.admin_audit_status end,
        admin_audit_note = case when v_note <> '' then v_note else v_actor_label || '已确认退款完成' end,
        admin_audited_at = now(),
        admin_audited_by = v_actor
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

      update public.payment_transactions pt
      set status = 'expired',
          failure_reason = coalesce(nullif(failure_reason, ''), v_actor_label || '已取消该订单')
      where p_order_id = any(pt.order_ids)
        and pt.status in ('pending', 'awaiting_verification')
        and (
          v_role = 'super_admin'
          or not exists (
            select 1 from public.orders o2
            where o2.id = any(pt.order_ids)
              and o2.agent_team_id is distinct from v_my_team_id
          )
        );
    end if;

    update public.orders
    set order_status = v_next_status,
        payment_status = case
          when v_next_status = 'cancelled' and payment_status = 'paid' then 'refund_pending'
          when v_next_status = 'cancelled' and payment_status <> 'refunded' then 'cancelled'
          when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status in ('unpaid', 'cod_pending') then 'paid'
          else payment_status
        end,
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = case when v_next_status in ('shipped', 'delivered') and shipped_at is null then now() else shipped_at end,
        delivered_at = case when v_next_status = 'delivered' and delivered_at is null then now() else delivered_at end,
        admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
        admin_audited_at = now(),
        admin_audited_by = v_actor
    where id = p_order_id;
  else
    raise exception '不支持的操作类型: %', p_action;
  end if;

  perform public.sync_order_financial_record(p_order_id);

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_actor, 'order_' || p_action, 'order', p_order_id::text,
    v_actor_label || '订单处理 (' || p_action || ') · ' || v_order.order_number,
    jsonb_build_object(
      'note', v_note,
      'next_status', p_next_order_status,
      'settlement', v_settle_res,
      'actor_role', v_role,
      'agent_team_id', v_order.agent_team_id
    )
  );

  return jsonb_build_object(
    'success', true,
    'action', p_action,
    'settlement', v_settle_res
  );
end;
$$;

revoke all on function public.admin_process_order(uuid, text, text, text, text, text) from public;
grant execute on function public.admin_process_order(uuid, text, text, text, text, text) to authenticated;

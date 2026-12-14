-- ============================================================================
-- 大马优品 MYYouPin · 023:
--   1. 管理员订单一体化处理（审核 + 状态/物流同步 + 一键完成订单并下发款项给卖家）
--   2. 双钱包完全独立体系：
--      - 钱包一（balance_myr）：进货充值钱包 —— 卖家/用户充值入账，仅限选品库采购进货/消费，不可提现
--      - 钱包二（earnings_balance_myr）：卖货收益钱包 —— 订单结算/佣金收益独立入账，支持银行提现
-- 说明：本迁移幂等安全，可直接粘贴至 Supabase SQL Editor 执行，不删除存量数据。
-- ============================================================================

-- 1. 扩展 wallets 表：新增独立的可提现卖货收益钱包字段
alter table public.wallets
  add column if not exists earnings_balance_myr numeric(12,2) not null default 0.00 check (earnings_balance_myr >= 0),
  add column if not exists earnings_frozen_myr numeric(12,2) not null default 0.00 check (earnings_frozen_myr >= 0),
  add column if not exists total_earnings_myr numeric(12,2) not null default 0.00 check (total_earnings_myr >= 0);

-- 2. 扩展 wallet_transactions 表：记录所属钱包类型 (recharge | earnings) 并支持选品库采购流水类型
alter table public.wallet_transactions
  add column if not exists wallet_bucket text not null default 'recharge';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'wallet_transactions_wallet_bucket_check'
  ) then
    alter table public.wallet_transactions
      add constraint wallet_transactions_wallet_bucket_check
      check (wallet_bucket in ('recharge', 'earnings'));
  end if;
end $$;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.wallet_transactions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tx_type%'
  loop
    execute format('alter table public.wallet_transactions drop constraint if exists %I', v_con.conname);
  end loop;

  alter table public.wallet_transactions
    add constraint wallet_transactions_tx_type_check
    check (
      tx_type in (
        'topup',
        'purchase',
        'sourcing_purchase',
        'refund',
        'withdrawal',
        'withdrawal_refund',
        'admin_credit',
        'admin_debit',
        'freeze',
        'unfreeze',
        'settlement',
        'commission'
      )
    );
end $$;

-- 回填存量流水所属钱包标签（幂等）
update public.wallet_transactions
set wallet_bucket = 'earnings'
where wallet_bucket = 'recharge'
  and tx_type in ('settlement', 'commission', 'withdrawal', 'withdrawal_refund');

-- 将存量商家/代理历史已结算货款或佣金平滑迁入独立收益钱包（仅在首次迁移且收益钱包为 0 时执行，避免重复迁移）
do $$
declare
  v_rec record;
  v_move numeric(12,2);
begin
  for v_rec in
    select
      w.id as wallet_id,
      w.user_id,
      w.balance_myr,
      coalesce((
        select sum(t.amount_myr)
        from public.wallet_transactions t
        where t.user_id = w.user_id
          and t.tx_type in ('settlement', 'commission')
          and t.amount_myr > 0
      ), 0) as settled_sum
    from public.wallets w
    join public.profiles p on p.id = w.user_id
    where p.role in ('merchant', 'agent_admin')
      and w.earnings_balance_myr = 0
      and w.total_earnings_myr = 0
  loop
    if v_rec.settled_sum > 0 then
      v_move := least(v_rec.balance_myr, v_rec.settled_sum);
      update public.wallets
      set
        balance_myr = balance_myr - v_move,
        earnings_balance_myr = earnings_balance_myr + v_move,
        total_earnings_myr = v_rec.settled_sum
      where id = v_rec.wallet_id;
    end if;
  end loop;
end $$;

-- 3. 升级 settle_order_financials：订单结算净货款与代理佣金严格入账至「卖货收益钱包 (earnings_balance_myr)」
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

-- 4. 升级充值审核 RPC：充值资金严格进入「进货充值钱包 (balance_myr)」，明确标记 wallet_bucket='recharge'
create or replace function public.admin_review_wallet_topup(
  p_topup_id uuid,
  p_decision text,
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_topup public.wallet_topups%rowtype;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_admin_note, ''));
begin
  if v_admin_id is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可审核充值申请';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception '无效的审核操作';
  end if;

  select * into v_topup from public.wallet_topups where id = p_topup_id for update;
  if not found then
    raise exception '未找到该充值申请';
  end if;
  if v_topup.status <> 'pending' then
    raise exception '该充值申请已处理，不可重复审核';
  end if;

  if p_decision = 'approved' then
    insert into public.wallets (user_id) values (v_topup.user_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_topup.user_id for update;

    update public.wallets
    set
      balance_myr = balance_myr + v_topup.amount_myr,
      total_recharged_myr = total_recharged_myr + v_topup.amount_myr
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_topup.user_id,
      'recharge',
      'topup',
      v_topup.amount_myr,
      v_wallet.balance_myr,
      'topup',
      v_topup.id,
      case when v_note <> '' then '进货充值审核入账：' || v_note else '进货充值审核通过入账（仅限选品库采购，不可提现）' end,
      v_admin_id
    );
  end if;

  update public.wallet_topups
  set
    status = p_decision,
    admin_note = v_note,
    reviewed_by = v_admin_id,
    reviewed_at = now()
  where id = p_topup_id;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_admin_id,
    'wallet_topup_' || p_decision,
    'wallet_topup',
    p_topup_id::text,
    case
      when p_decision = 'approved' then '审核通过进货钱包充值 RM ' || v_topup.amount_myr
      else '驳回钱包充值申请 RM ' || v_topup.amount_myr
    end,
    jsonb_build_object('user_id', v_topup.user_id, 'amount_myr', v_topup.amount_myr, 'wallet_bucket', 'recharge', 'note', v_note)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_review_wallet_topup(uuid, text, text) from public;
grant execute on function public.admin_review_wallet_topup(uuid, text, text) to authenticated;

-- 5. 升级提现申请与审核 RPC：严禁提现进货充值钱包，仅允许从「卖货收益钱包 (earnings_balance_myr)」提现
create or replace function public.submit_wallet_withdrawal(
  p_amount_myr numeric,
  p_bank_name text,
  p_bank_account_no text,
  p_bank_holder_name text,
  p_user_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.account_status;
  v_wallet public.wallets%rowtype;
  v_wd public.wallet_withdrawals%rowtype;
  v_amt numeric(12,2);
begin
  if v_uid is null then
    raise exception '请先登录后再申请提现';
  end if;

  select account_status into v_status from public.profiles where id = v_uid;
  if v_status is distinct from 'active' then
    raise exception '当前账号状态不可申请提现';
  end if;

  v_amt := round(coalesce(p_amount_myr, 0)::numeric, 2);
  if v_amt < 10 or v_amt > 50000 then
    raise exception '单笔提现金额须在 RM 10.00 至 RM 50,000.00 之间';
  end if;

  if trim(coalesce(p_bank_name, '')) = '' or trim(coalesce(p_bank_account_no, '')) = '' or trim(coalesce(p_bank_holder_name, '')) = '' then
    raise exception '请填写完整的收款银行、账号及户名';
  end if;

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_uid for update;

  if v_wallet.earnings_balance_myr < v_amt then
    raise exception '可提现卖货收益余额不足（当前可提现 RM %）；充值进货钱包仅限选品库采购使用，不可提现', v_wallet.earnings_balance_myr;
  end if;

  update public.wallets
  set
    earnings_balance_myr = earnings_balance_myr - v_amt,
    earnings_frozen_myr = earnings_frozen_myr + v_amt
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_withdrawals (
    user_id, amount_myr, bank_name, bank_account_no, bank_holder_name, user_note
  )
  values (
    v_uid,
    v_amt,
    trim(p_bank_name),
    trim(p_bank_account_no),
    trim(p_bank_holder_name),
    trim(coalesce(p_user_note, ''))
  )
  returning * into v_wd;

  insert into public.wallet_transactions (
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_uid,
    'earnings',
    'withdrawal',
    -v_amt,
    v_wallet.earnings_balance_myr,
    'withdrawal',
    v_wd.id,
    '卖货收益提现申请冻结：' || trim(p_bank_name) || ' (' || trim(p_bank_account_no) || ')',
    v_uid
  );

  return jsonb_build_object('success', true, 'withdrawal', to_jsonb(v_wd));
end;
$$;

revoke all on function public.submit_wallet_withdrawal(numeric, text, text, text, text) from public;
grant execute on function public.submit_wallet_withdrawal(numeric, text, text, text, text) to authenticated;

create or replace function public.admin_review_wallet_withdrawal(
  p_withdrawal_id uuid,
  p_decision text,
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_wd public.wallet_withdrawals%rowtype;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_admin_note, ''));
  v_from_earnings_frozen numeric(12,2);
  v_from_legacy_frozen numeric(12,2);
begin
  if v_admin_id is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可审核提现申请';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception '无效的审核操作';
  end if;

  select * into v_wd from public.wallet_withdrawals where id = p_withdrawal_id for update;
  if not found then
    raise exception '未找到该提现申请';
  end if;
  if v_wd.status <> 'pending' then
    raise exception '该提现申请已处理，不可重复审核';
  end if;

  select * into v_wallet from public.wallets where user_id = v_wd.user_id for update;
  v_from_earnings_frozen := least(v_wallet.earnings_frozen_myr, v_wd.amount_myr);
  v_from_legacy_frozen := greatest(0, v_wd.amount_myr - v_from_earnings_frozen);

  if p_decision = 'approved' then
    update public.wallets
    set
      earnings_frozen_myr = greatest(0, earnings_frozen_myr - v_from_earnings_frozen),
      frozen_myr = greatest(0, frozen_myr - v_from_legacy_frozen),
      total_withdrawn_myr = total_withdrawn_myr + v_wd.amount_myr
    where id = v_wallet.id;
  else
    update public.wallets
    set
      earnings_frozen_myr = greatest(0, earnings_frozen_myr - v_from_earnings_frozen),
      frozen_myr = greatest(0, frozen_myr - v_from_legacy_frozen),
      earnings_balance_myr = earnings_balance_myr + v_wd.amount_myr
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_wd.user_id,
      'earnings',
      'withdrawal_refund',
      v_wd.amount_myr,
      v_wallet.earnings_balance_myr,
      'withdrawal',
      v_wd.id,
      case when v_note <> '' then '提现驳回退回收益钱包：' || v_note else '提现申请驳回，资金退回可提现卖货收益钱包' end,
      v_admin_id
    );
  end if;

  update public.wallet_withdrawals
  set
    status = p_decision,
    admin_note = v_note,
    reviewed_by = v_admin_id,
    reviewed_at = now()
  where id = p_withdrawal_id;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_admin_id,
    'wallet_withdrawal_' || p_decision,
    'wallet_withdrawal',
    p_withdrawal_id::text,
    case
      when p_decision = 'approved' then '批准并打款收益提现 RM ' || v_wd.amount_myr
      else '驳回收益提现申请并退回 RM ' || v_wd.amount_myr
    end,
    jsonb_build_object('user_id', v_wd.user_id, 'amount_myr', v_wd.amount_myr, 'wallet_bucket', 'earnings', 'note', v_note)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_review_wallet_withdrawal(uuid, text, text) from public;
grant execute on function public.admin_review_wallet_withdrawal(uuid, text, text) to authenticated;

-- 6. 选品库采购扣款 RPC：严格仅扣除「进货充值钱包 (balance_myr)」，绝不动用卖货收益钱包
create or replace function public.spend_sourcing_wallet(
  p_amount_myr numeric,
  p_reference_type text default 'sourcing',
  p_reference_id uuid default null,
  p_note text default '选品库采购商品扣款'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.account_status;
  v_wallet public.wallets%rowtype;
  v_amt numeric(12,2);
begin
  if v_uid is null then
    raise exception '请先登录后再使用进货钱包采购';
  end if;

  select account_status into v_status from public.profiles where id = v_uid;
  if v_status is distinct from 'active' then
    raise exception '当前账号状态不可操作进货钱包';
  end if;

  v_amt := round(coalesce(p_amount_myr, 0)::numeric, 2);
  if v_amt <= 0 then
    raise exception '采购扣款金额必须大于 0';
  end if;

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = v_uid for update;

  if v_wallet.balance_myr < v_amt then
    raise exception '进货充值钱包余额不足（当前 RM %，需付 RM %）；请先充值进货钱包', v_wallet.balance_myr, v_amt;
  end if;

  update public.wallets
  set
    balance_myr = balance_myr - v_amt,
    total_spent_myr = total_spent_myr + v_amt
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.wallet_transactions (
    user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_uid,
    'recharge',
    'sourcing_purchase',
    -v_amt,
    v_wallet.balance_myr,
    coalesce(nullif(trim(p_reference_type), ''), 'sourcing'),
    p_reference_id,
    coalesce(nullif(trim(p_note), ''), '选品库采购商品扣款'),
    v_uid
  );

  return jsonb_build_object(
    'success', true,
    'balance_after_myr', v_wallet.balance_myr,
    'earnings_balance_myr', v_wallet.earnings_balance_myr
  );
end;
$$;

revoke all on function public.spend_sourcing_wallet(numeric, text, uuid, text) from public;
grant execute on function public.spend_sourcing_wallet(numeric, text, uuid, text) to authenticated;

-- 7. 升级超级管理员调账 RPC：支持分别调控「进货充值钱包 (recharge)」与「可提现卖货收益钱包 (earnings)」
drop function if exists public.admin_adjust_wallet(uuid, text, numeric, text);

create or replace function public.admin_adjust_wallet(
  p_target_user_id uuid,
  p_mode text,
  p_amount_myr numeric,
  p_note text default '',
  p_wallet_bucket text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_amt numeric(12,2);
  v_diff numeric(12,2);
  v_tx_type text;
  v_note text := trim(coalesce(p_note, ''));
  v_bucket text := coalesce(
    nullif(trim(coalesce(p_wallet_bucket, '')), ''),
    case when p_mode = 'settlement' then 'earnings' else 'recharge' end
  );
  v_after numeric(12,2);
begin
  if v_admin_id is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可直接调整用户钱包资金';
  end if;

  if v_bucket not in ('recharge', 'earnings') then
    raise exception '无效的钱包账户类型: %', v_bucket;
  end if;

  if p_mode not in ('credit', 'debit', 'freeze', 'unfreeze', 'set_balance', 'settlement') then
    raise exception '不支持的资金调整模式: %', p_mode;
  end if;

  v_amt := round(coalesce(p_amount_myr, 0)::numeric, 2);
  if p_mode <> 'set_balance' and v_amt <= 0 then
    raise exception '调整金额必须大于 0';
  end if;
  if p_mode = 'set_balance' and v_amt < 0 then
    raise exception '钱包余额不可设置为负数';
  end if;

  insert into public.wallets (user_id) values (p_target_user_id) on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = p_target_user_id for update;

  if v_bucket = 'earnings' then
    if p_mode in ('credit', 'settlement') then
      v_diff := v_amt;
      v_tx_type := case when p_mode = 'settlement' then 'settlement' else 'admin_credit' end;
      update public.wallets
      set
        earnings_balance_myr = earnings_balance_myr + v_amt,
        total_earnings_myr = total_earnings_myr + v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'debit' then
      if v_wallet.earnings_balance_myr < v_amt then
        raise exception '该用户卖货收益余额仅 RM %，不足扣减 RM %', v_wallet.earnings_balance_myr, v_amt;
      end if;
      v_diff := -v_amt;
      v_tx_type := 'admin_debit';
      update public.wallets
      set earnings_balance_myr = earnings_balance_myr - v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'freeze' then
      if v_wallet.earnings_balance_myr < v_amt then
        raise exception '该用户卖货收益余额仅 RM %，无法冻结 RM %', v_wallet.earnings_balance_myr, v_amt;
      end if;
      v_diff := -v_amt;
      v_tx_type := 'freeze';
      update public.wallets
      set
        earnings_balance_myr = earnings_balance_myr - v_amt,
        earnings_frozen_myr = earnings_frozen_myr + v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'unfreeze' then
      if v_wallet.earnings_frozen_myr < v_amt then
        raise exception '该用户收益冻结资金仅 RM %，无法解冻 RM %', v_wallet.earnings_frozen_myr, v_amt;
      end if;
      v_diff := v_amt;
      v_tx_type := 'unfreeze';
      update public.wallets
      set
        earnings_frozen_myr = earnings_frozen_myr - v_amt,
        earnings_balance_myr = earnings_balance_myr + v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'set_balance' then
      v_diff := v_amt - v_wallet.earnings_balance_myr;
      v_tx_type := case when v_diff >= 0 then 'admin_credit' else 'admin_debit' end;
      update public.wallets
      set earnings_balance_myr = v_amt
      where id = v_wallet.id
      returning * into v_wallet;
    end if;

    v_after := v_wallet.earnings_balance_myr;
  else
    -- recharge bucket (进货充值钱包，不可提现)
    if p_mode in ('credit', 'settlement') then
      v_diff := v_amt;
      v_tx_type := 'admin_credit';
      update public.wallets
      set
        balance_myr = balance_myr + v_amt,
        total_recharged_myr = total_recharged_myr + v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'debit' then
      if v_wallet.balance_myr < v_amt then
        raise exception '该用户进货充值余额仅 RM %，不足扣减 RM %', v_wallet.balance_myr, v_amt;
      end if;
      v_diff := -v_amt;
      v_tx_type := 'admin_debit';
      update public.wallets
      set balance_myr = balance_myr - v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'freeze' then
      if v_wallet.balance_myr < v_amt then
        raise exception '该用户进货充值余额仅 RM %，无法冻结 RM %', v_wallet.balance_myr, v_amt;
      end if;
      v_diff := -v_amt;
      v_tx_type := 'freeze';
      update public.wallets
      set
        balance_myr = balance_myr - v_amt,
        frozen_myr = frozen_myr + v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'unfreeze' then
      if v_wallet.frozen_myr < v_amt then
        raise exception '该用户进货冻结资金仅 RM %，无法解冻 RM %', v_wallet.frozen_myr, v_amt;
      end if;
      v_diff := v_amt;
      v_tx_type := 'unfreeze';
      update public.wallets
      set
        frozen_myr = frozen_myr - v_amt,
        balance_myr = balance_myr + v_amt
      where id = v_wallet.id
      returning * into v_wallet;

    elsif p_mode = 'set_balance' then
      v_diff := v_amt - v_wallet.balance_myr;
      v_tx_type := case when v_diff >= 0 then 'admin_credit' else 'admin_debit' end;
      update public.wallets
      set balance_myr = v_amt
      where id = v_wallet.id
      returning * into v_wallet;
    end if;

    v_after := v_wallet.balance_myr;
  end if;

  if v_diff <> 0 then
    insert into public.wallet_transactions (
      user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      p_target_user_id,
      v_bucket,
      v_tx_type,
      v_diff,
      v_after,
      'admin',
      case when v_note <> '' then v_note else '管理员后台资金调整 (' || v_bucket || '/' || p_mode || ')' end,
      v_admin_id
    );
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_admin_id,
    'wallet_' || v_bucket || '_' || p_mode,
    'wallet',
    p_target_user_id::text,
    '调整用户' || case when v_bucket = 'earnings' then '卖货收益钱包' else '进货充值钱包' end || ' (' || p_mode || ') RM ' || v_amt,
    jsonb_build_object('wallet_bucket', v_bucket, 'mode', p_mode, 'amount_myr', v_amt, 'note', v_note)
  );

  return jsonb_build_object('success', true, 'wallet', to_jsonb(v_wallet));
end;
$$;

revoke all on function public.admin_adjust_wallet(uuid, text, numeric, text, text) from public;
grant execute on function public.admin_adjust_wallet(uuid, text, numeric, text, text) to authenticated;

-- 8. 升级 admin_process_order：一体化支持（审核通过同时保存状态/物流 + 新增 complete_and_settle 一键完成并下发款项给卖家收益钱包）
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
  v_settle_res jsonb := null;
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
          when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status in ('unpaid', 'cod_pending') then 'paid'
          else payment_status
        end,
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = case when v_next_status in ('shipped', 'delivered') and shipped_at is null then now() else shipped_at end,
        delivered_at = case when v_next_status = 'delivered' and delivered_at is null then now() else delivered_at end
    where id = p_order_id;

    if v_next_status in ('paid', 'processing', 'shipped', 'delivered') then
      update public.payment_transactions
      set status = 'paid', verified_by = coalesce(verified_by, auth.uid()), verified_at = coalesce(verified_at, now())
      where p_order_id = any(order_ids)
        and status in ('pending', 'awaiting_verification');
    end if;

  elsif p_action = 'complete_and_settle' then
    if v_order.order_status = 'cancelled' or v_order.payment_status = 'refunded' then
      raise exception '已取消或已退款订单不可完成结算下发款项';
    end if;

    update public.orders
    set admin_audit_status = 'approved',
        admin_audit_note = case when v_note <> '' then v_note else coalesce(nullif(admin_audit_note, ''), '管理员审核完成订单并下发款项至卖家收益钱包') end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid(),
        order_status = 'delivered',
        payment_status = 'paid',
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = coalesce(shipped_at, now()),
        delivered_at = coalesce(delivered_at, now())
    where id = p_order_id;

    update public.payment_transactions
    set status = 'paid', verified_by = coalesce(verified_by, auth.uid()), verified_at = coalesce(verified_at, now())
    where p_order_id = any(order_ids)
      and status in ('pending', 'awaiting_verification');

    perform public.sync_order_financial_record(p_order_id);
    v_settle_res := public.settle_order_financials(p_order_id);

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
        user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'recharge', 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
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
        user_id, wallet_bucket, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'recharge', 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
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
          when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status in ('unpaid', 'cod_pending') then 'paid'
          else payment_status
        end,
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = case when v_next_status in ('shipped', 'delivered') and shipped_at is null then now() else shipped_at end,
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
    jsonb_build_object('note', v_note, 'next_status', p_next_order_status, 'settlement', v_settle_res)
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

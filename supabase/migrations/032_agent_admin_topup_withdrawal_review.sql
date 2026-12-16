-- ============================================================================
-- 大马优品 MYYouPin · 032:
--   授予代理管理员 (agent_admin) 审核本团队旗下商家「充值申请」与「提现申请」权限：
--   1. 扩展 wallet_topups / wallet_withdrawals / wallets SELECT RLS，仅限查看自己及本团队商家记录。
--   2. 升级 admin_review_wallet_topup 与 admin_review_wallet_withdrawal RPC：
--      - 允许 super_admin 与 agent_admin 调用。
--      - 代理管理员严格限制：禁止审核本人申请（防自审），仅可审核归属本团队旗下商家的申请。
--      - 完整保留双钱包隔离逻辑（充值入进货充值钱包，提现仅扣/退卖货收益钱包）与操作审计日志。
-- 说明：本迁移幂等安全，可直接粘贴至 Supabase SQL Editor 执行。
-- ============================================================================

-- 1. 扩展 wallets SELECT 策略：允许代理管理员查看本团队旗下商家钱包余额（只读）
drop policy if exists "wallets_select_own_or_admin" on public.wallets;
create policy "wallets_select_own_or_admin"
on public.wallets for select
using (
  user_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1
      from public.merchants m
      where m.owner_id = wallets.user_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

-- 2. 扩展 wallet_topups SELECT 策略：允许代理管理员查看本团队旗下商家的充值申请
drop policy if exists "wallet_topups_select_own_or_admin" on public.wallet_topups;
create policy "wallet_topups_select_own_or_admin"
on public.wallet_topups for select
using (
  user_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1
      from public.merchants m
      where m.owner_id = wallet_topups.user_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

-- 3. 扩展 wallet_withdrawals SELECT 策略：允许代理管理员查看本团队旗下商家的提现申请
drop policy if exists "wallet_withdrawals_select_own_or_admin" on public.wallet_withdrawals;
create policy "wallet_withdrawals_select_own_or_admin"
on public.wallet_withdrawals for select
using (
  user_id = auth.uid()
  or public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1
      from public.merchants m
      where m.owner_id = wallet_withdrawals.user_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

-- 4. 升级充值审核 RPC：支持超级管理员及本团队代理管理员（严格防自审与跨团队隔离）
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
  v_role text := public.get_my_role();
  v_my_team_id uuid;
  v_topup public.wallet_topups%rowtype;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_admin_note, ''));
begin
  if v_admin_id is null or v_role not in ('super_admin', 'agent_admin') then
    raise exception '权限不足：仅超级管理员或代理管理员可审核充值申请';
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

  if v_role = 'agent_admin' then
    if v_topup.user_id = v_admin_id then
      raise exception '权限不足：代理管理员不可审核自己的充值申请';
    end if;
    v_my_team_id := public.get_my_agent_team_id();
    if v_my_team_id is null or not exists (
      select 1
      from public.merchants m
      where m.owner_id = v_topup.user_id
        and m.agent_team_id = v_my_team_id
    ) then
      raise exception '权限不足：代理管理员仅可审核本团队旗下商家的充值申请';
    end if;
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
    jsonb_build_object(
      'user_id', v_topup.user_id,
      'amount_myr', v_topup.amount_myr,
      'wallet_bucket', 'recharge',
      'note', v_note,
      'reviewer_role', v_role,
      'agent_team_id', v_my_team_id
    )
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_review_wallet_topup(uuid, text, text) from public;
grant execute on function public.admin_review_wallet_topup(uuid, text, text) to authenticated;

-- 5. 升级提现审核 RPC：支持超级管理员及本团队代理管理员（严格防自审与跨团队隔离）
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
  v_role text := public.get_my_role();
  v_my_team_id uuid;
  v_wd public.wallet_withdrawals%rowtype;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_admin_note, ''));
  v_from_earnings_frozen numeric(12,2);
  v_from_legacy_frozen numeric(12,2);
begin
  if v_admin_id is null or v_role not in ('super_admin', 'agent_admin') then
    raise exception '权限不足：仅超级管理员或代理管理员可审核提现申请';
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

  if v_role = 'agent_admin' then
    if v_wd.user_id = v_admin_id then
      raise exception '权限不足：代理管理员不可审核自己的提现申请';
    end if;
    v_my_team_id := public.get_my_agent_team_id();
    if v_my_team_id is null or not exists (
      select 1
      from public.merchants m
      where m.owner_id = v_wd.user_id
        and m.agent_team_id = v_my_team_id
    ) then
      raise exception '权限不足：代理管理员仅可审核本团队旗下商家的提现申请';
    end if;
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
    jsonb_build_object(
      'user_id', v_wd.user_id,
      'amount_myr', v_wd.amount_myr,
      'wallet_bucket', 'earnings',
      'note', v_note,
      'reviewer_role', v_role,
      'agent_team_id', v_my_team_id
    )
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_review_wallet_withdrawal(uuid, text, text) from public;
grant execute on function public.admin_review_wallet_withdrawal(uuid, text, text) to authenticated;

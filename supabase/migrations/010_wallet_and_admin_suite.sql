-- ============================================================================
-- 大马优品 MYYouPin · Phase 10: 平台钱包充值体系、审计日志与超管财务调控
-- ============================================================================

-- 1. 扩展 platform_settings 与 shipping_addresses 权限
alter table public.platform_settings
  add column if not exists announcement_text text not null default '全马本地直发 · 单店满 RM 69 免运费';

drop policy if exists "shipping_addresses_super_admin_manage" on public.shipping_addresses;
create policy "shipping_addresses_super_admin_manage"
on public.shipping_addresses for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 2. 钱包主表 (wallets) —— 仅允许通过受控 SECURITY DEFINER RPC 修改余额
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  balance_myr numeric(12,2) not null default 0.00 check (balance_myr >= 0),
  frozen_myr numeric(12,2) not null default 0.00 check (frozen_myr >= 0),
  total_recharged_myr numeric(12,2) not null default 0.00 check (total_recharged_myr >= 0),
  total_spent_myr numeric(12,2) not null default 0.00 check (total_spent_myr >= 0),
  total_withdrawn_myr numeric(12,2) not null default 0.00 check (total_withdrawn_myr >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wallets_user on public.wallets(user_id);

drop trigger if exists trg_wallets_updated_at on public.wallets;
create trigger trg_wallets_updated_at
  before update on public.wallets
  for each row execute function public.set_updated_at();

alter table public.wallets enable row level security;

drop policy if exists "wallets_select_own_or_admin" on public.wallets;
create policy "wallets_select_own_or_admin"
on public.wallets for select
using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

-- 自动为新用户及存量用户初始化钱包
create or replace function public.ensure_profile_wallet()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.wallets (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_profiles_init_wallet on public.profiles;
create trigger trg_profiles_init_wallet
  after insert on public.profiles
  for each row execute function public.ensure_profile_wallet();

insert into public.wallets (user_id)
select id from public.profiles
on conflict (user_id) do nothing;

-- 3. 钱包收支流水表 (wallet_transactions)
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tx_type text not null check (
    tx_type in (
      'topup',
      'purchase',
      'refund',
      'withdrawal',
      'withdrawal_refund',
      'admin_credit',
      'admin_debit',
      'freeze',
      'unfreeze',
      'settlement'
    )
  ),
  amount_myr numeric(12,2) not null,
  balance_after_myr numeric(12,2) not null,
  reference_type text not null default '',
  reference_id uuid,
  note text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wallet_tx_user_created
  on public.wallet_transactions(user_id, created_at desc);

alter table public.wallet_transactions enable row level security;

drop policy if exists "wallet_tx_select_own_or_admin" on public.wallet_transactions;
create policy "wallet_tx_select_own_or_admin"
on public.wallet_transactions for select
using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

-- 4. 钱包充值申请表 (wallet_topups)
create table if not exists public.wallet_topups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_myr numeric(12,2) not null check (amount_myr > 0 and amount_myr <= 50000),
  payment_method text not null default 'fpx',
  reference_no text not null default '',
  user_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wallet_topups_status on public.wallet_topups(status, created_at desc);
create index if not exists idx_wallet_topups_user on public.wallet_topups(user_id, created_at desc);

drop trigger if exists trg_wallet_topups_updated_at on public.wallet_topups;
create trigger trg_wallet_topups_updated_at
  before update on public.wallet_topups
  for each row execute function public.set_updated_at();

alter table public.wallet_topups enable row level security;

drop policy if exists "wallet_topups_select_own_or_admin" on public.wallet_topups;
create policy "wallet_topups_select_own_or_admin"
on public.wallet_topups for select
using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

-- 5. 钱包提现申请表 (wallet_withdrawals)
create table if not exists public.wallet_withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_myr numeric(12,2) not null check (amount_myr >= 10 and amount_myr <= 50000),
  bank_name text not null,
  bank_account_no text not null,
  bank_holder_name text not null,
  user_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wallet_withdrawals_status on public.wallet_withdrawals(status, created_at desc);
create index if not exists idx_wallet_withdrawals_user on public.wallet_withdrawals(user_id, created_at desc);

drop trigger if exists trg_wallet_withdrawals_updated_at on public.wallet_withdrawals;
create trigger trg_wallet_withdrawals_updated_at
  before update on public.wallet_withdrawals
  for each row execute function public.set_updated_at();

alter table public.wallet_withdrawals enable row level security;

drop policy if exists "wallet_withdrawals_select_own_or_admin" on public.wallet_withdrawals;
create policy "wallet_withdrawals_select_own_or_admin"
on public.wallet_withdrawals for select
using (user_id = auth.uid() or public.get_my_role() = 'super_admin');

-- 6. 超级管理员操作审计日志表 (admin_audit_logs)
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null default '',
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs(created_at desc);

alter table public.admin_audit_logs enable row level security;

drop policy if exists "admin_audit_logs_super_admin_only" on public.admin_audit_logs;
create policy "admin_audit_logs_super_admin_only"
on public.admin_audit_logs for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 7. 用户提交充值申请 RPC
create or replace function public.submit_wallet_topup(
  p_amount_myr numeric,
  p_payment_method text default 'fpx',
  p_reference_no text default '',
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
  v_topup public.wallet_topups%rowtype;
begin
  if v_uid is null then
    raise exception '请先登录后再申请钱包充值';
  end if;

  select account_status into v_status from public.profiles where id = v_uid;
  if v_status is distinct from 'active' then
    raise exception '当前账号状态不可发起充值';
  end if;

  if p_amount_myr is null or p_amount_myr <= 0 or p_amount_myr > 50000 then
    raise exception '单笔充值金额须在 RM 1.00 至 RM 50,000.00 之间';
  end if;

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;

  insert into public.wallet_topups (
    user_id, amount_myr, payment_method, reference_no, user_note
  )
  values (
    v_uid,
    round(p_amount_myr::numeric, 2),
    coalesce(nullif(trim(p_payment_method), ''), 'fpx'),
    trim(coalesce(p_reference_no, '')),
    trim(coalesce(p_user_note, ''))
  )
  returning * into v_topup;

  return jsonb_build_object('success', true, 'topup', to_jsonb(v_topup));
end;
$$;

revoke all on function public.submit_wallet_topup(numeric, text, text, text) from public;
grant execute on function public.submit_wallet_topup(numeric, text, text, text) to authenticated;

-- 8. 超级管理员审核充值申请 RPC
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
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_topup.user_id,
      'topup',
      v_topup.amount_myr,
      v_wallet.balance_myr,
      'topup',
      v_topup.id,
      case when v_note <> '' then '充值审核入账：' || v_note else '钱包充值审核通过入账' end,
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
      when p_decision = 'approved' then '审核通过钱包充值 RM ' || v_topup.amount_myr
      else '驳回钱包充值申请 RM ' || v_topup.amount_myr
    end,
    jsonb_build_object('user_id', v_topup.user_id, 'amount_myr', v_topup.amount_myr, 'note', v_note)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_review_wallet_topup(uuid, text, text) from public;
grant execute on function public.admin_review_wallet_topup(uuid, text, text) to authenticated;

-- 9. 用户提交提现申请 RPC（原子冻结可用余额）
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

  if v_wallet.balance_myr < v_amt then
    raise exception '可用钱包余额不足（当前 RM %）', v_wallet.balance_myr;
  end if;

  update public.wallets
  set
    balance_myr = balance_myr - v_amt,
    frozen_myr = frozen_myr + v_amt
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
    user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
  )
  values (
    v_uid,
    'withdrawal',
    -v_amt,
    v_wallet.balance_myr,
    'withdrawal',
    v_wd.id,
    '提现申请冻结：' || trim(p_bank_name) || ' (' || trim(p_bank_account_no) || ')',
    v_uid
  );

  return jsonb_build_object('success', true, 'withdrawal', to_jsonb(v_wd));
end;
$$;

revoke all on function public.submit_wallet_withdrawal(numeric, text, text, text, text) from public;
grant execute on function public.submit_wallet_withdrawal(numeric, text, text, text, text) to authenticated;

-- 10. 超级管理员审核提现申请 RPC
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

  if p_decision = 'approved' then
    update public.wallets
    set
      frozen_myr = greatest(0, frozen_myr - v_wd.amount_myr),
      total_withdrawn_myr = total_withdrawn_myr + v_wd.amount_myr
    where id = v_wallet.id;
  else
    update public.wallets
    set
      frozen_myr = greatest(0, frozen_myr - v_wd.amount_myr),
      balance_myr = balance_myr + v_wd.amount_myr
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_wd.user_id,
      'withdrawal_refund',
      v_wd.amount_myr,
      v_wallet.balance_myr,
      'withdrawal',
      v_wd.id,
      case when v_note <> '' then '提现驳回退回：' || v_note else '提现申请驳回，资金退回钱包可用余额' end,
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
      when p_decision = 'approved' then '批准并打款提现 RM ' || v_wd.amount_myr
      else '驳回提现申请并退回 RM ' || v_wd.amount_myr
    end,
    jsonb_build_object('user_id', v_wd.user_id, 'amount_myr', v_wd.amount_myr, 'note', v_note)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_review_wallet_withdrawal(uuid, text, text) from public;
grant execute on function public.admin_review_wallet_withdrawal(uuid, text, text) to authenticated;

-- 11. 超级管理员直接调控用户钱包余额 RPC（充值/加款/扣款/冻结/解冻/直接设额）
create or replace function public.admin_adjust_wallet(
  p_target_user_id uuid,
  p_mode text,
  p_amount_myr numeric,
  p_note text default ''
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
begin
  if v_admin_id is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可直接调整用户钱包资金';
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

  if p_mode in ('credit', 'settlement') then
    v_diff := v_amt;
    v_tx_type := case when p_mode = 'settlement' then 'settlement' else 'admin_credit' end;
    update public.wallets
    set
      balance_myr = balance_myr + v_amt,
      total_recharged_myr = case
        when p_mode = 'credit' then total_recharged_myr + v_amt
        else total_recharged_myr
      end
    where id = v_wallet.id
    returning * into v_wallet;

  elsif p_mode = 'debit' then
    if v_wallet.balance_myr < v_amt then
      raise exception '该用户可用余额仅 RM %，不足扣减 RM %', v_wallet.balance_myr, v_amt;
    end if;
    v_diff := -v_amt;
    v_tx_type := 'admin_debit';
    update public.wallets
    set balance_myr = balance_myr - v_amt
    where id = v_wallet.id
    returning * into v_wallet;

  elsif p_mode = 'freeze' then
    if v_wallet.balance_myr < v_amt then
      raise exception '该用户可用余额仅 RM %，无法冻结 RM %', v_wallet.balance_myr, v_amt;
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
      raise exception '该用户冻结资金仅 RM %，无法解冻 RM %', v_wallet.frozen_myr, v_amt;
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

  if v_diff <> 0 then
    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      p_target_user_id,
      v_tx_type,
      v_diff,
      v_wallet.balance_myr,
      'admin',
      case when v_note <> '' then v_note else '管理员后台资金调整 (' || p_mode || ')' end,
      v_admin_id
    );
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_admin_id,
    'wallet_' || p_mode,
    'wallet',
    p_target_user_id::text,
    '管理员调账 (' || p_mode || ')：变动 RM ' || v_diff || '，调后余额 RM ' || v_wallet.balance_myr,
    jsonb_build_object('mode', p_mode, 'amount_myr', v_amt, 'diff_myr', v_diff, 'note', v_note)
  );

  return jsonb_build_object('success', true, 'wallet', to_jsonb(v_wallet));
end;
$$;

revoke all on function public.admin_adjust_wallet(uuid, text, numeric, text) from public;
grant execute on function public.admin_adjust_wallet(uuid, text, numeric, text) to authenticated;

-- 12. 升级 place_order RPC 支持钱包余额支付 ('wallet') 原子扣款
create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_voucher_code text default null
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
  v_voucher record;
  v_has_voucher boolean := false;
  v_cart_total numeric(12,2) := 0;
  v_total_discount numeric(12,2) := 0;
  v_remaining_discount numeric(12,2) := 0;
  v_order_discount numeric(12,2) := 0;
  v_state text;
  v_is_east boolean;
  v_merchant_rec record;
  v_item_rec record;
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(12,2);
  v_shipping_fee numeric(12,2);
  v_total numeric(12,2);
  v_grand_total numeric(12,2) := 0;
  v_created_orders jsonb := '[]'::jsonb;
  v_order_status public.order_status;
  v_payment_status text;
  v_item_count integer := 0;
  v_merchant_count integer := 0;
  v_merchant_idx integer := 0;
  v_wallet public.wallets%rowtype;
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

  select coalesce(sum(p.price_myr * ci.quantity), 0), count(distinct p.merchant_id)
  into v_cart_total, v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = v_cart_id;

  if nullif(trim(coalesce(p_voucher_code, '')), '') is not null then
    select * into v_voucher
    from public.vouchers
    where upper(code) = upper(trim(p_voucher_code))
      and is_active = true
    for update;

    if not found then
      raise exception '优惠码无效或已停用';
    end if;
    if v_voucher.starts_at > now() then
      raise exception '该优惠券尚未开始生效';
    end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at < now() then
      raise exception '该优惠券已过期';
    end if;
    if v_voucher.usage_limit is not null and v_voucher.used_count >= v_voucher.usage_limit then
      raise exception '该优惠券已被领完';
    end if;
    if v_cart_total < v_voucher.min_spend_myr then
      raise exception '未达到优惠券最低消费门槛 RM %', v_voucher.min_spend_myr;
    end if;

    if v_voucher.discount_type = 'fixed' then
      v_total_discount := least(v_voucher.discount_value, v_cart_total);
    else
      v_total_discount := round((v_cart_total * v_voucher.discount_value / 100.0)::numeric, 2);
      if v_voucher.max_discount_myr is not null then
        v_total_discount := least(v_total_discount, v_voucher.max_discount_myr);
      end if;
      v_total_discount := least(v_total_discount, v_cart_total);
    end if;

    v_has_voucher := true;
    v_remaining_discount := v_total_discount;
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

  for v_merchant_rec in
    select distinct m.id as merchant_id, m.agent_team_id, m.status as merchant_status, m.store_name
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    join public.merchants m on m.id = p.merchant_id
    where ci.cart_id = v_cart_id
  loop
    v_merchant_idx := v_merchant_idx + 1;
    if v_merchant_rec.merchant_status <> 'active' then
      raise exception '商家“%”当前已暂停营业，请先移除相关商品', v_merchant_rec.store_name;
    end if;

    v_subtotal := 0;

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

    v_order_discount := 0;
    if v_has_voucher and v_cart_total > 0 then
      if v_merchant_idx = v_merchant_count then
        v_order_discount := least(v_remaining_discount, v_subtotal);
      else
        v_order_discount := least(round((v_total_discount * (v_subtotal / v_cart_total))::numeric, 2), v_subtotal);
        v_remaining_discount := greatest(0, v_remaining_discount - v_order_discount);
      end if;
    end if;

    v_total := greatest(0, v_subtotal - v_order_discount) + v_shipping_fee;
    v_grand_total := v_grand_total + v_total;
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
      discount_myr,
      voucher_code,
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
      v_order_discount,
      case when v_has_voucher then upper(v_voucher.code) else null end,
      v_total,
      coalesce(p_notes, '')
    )
    returning id into v_order_id;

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

  -- 若使用钱包余额付款，原子校验并扣除总额（失败将回滚整个订单与库存事务）
  if p_payment_method = 'wallet' then
    insert into public.wallets (user_id) values (v_buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_buyer_id for update;

    if v_wallet.balance_myr < v_grand_total then
      raise exception '钱包余额不足（当前 RM %，本单应付 RM %），请先充值或更换其他支付方式', v_wallet.balance_myr, v_grand_total;
    end if;

    update public.wallets
    set
      balance_myr = balance_myr - v_grand_total,
      total_spent_myr = total_spent_myr + v_grand_total
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      v_buyer_id,
      'purchase',
      -v_grand_total,
      v_wallet.balance_myr,
      'order',
      '钱包余额结账消费（共 ' || v_merchant_count || ' 笔订单）',
      v_buyer_id
    );
  end if;

  if v_has_voucher then
    update public.vouchers
    set used_count = used_count + 1
    where id = v_voucher.id;
  end if;

  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders
  );
end;
$$;

-- 13. 升级 cancel_buyer_order & admin_process_order 支持钱包支付自动退款回余额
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
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and buyer_id = auth.uid()
  for update;

  if not found then
    raise exception '未找到该订单或无权操作';
  end if;

  if v_order.order_status not in ('pending', 'paid') then
    raise exception '商家已开始备货或已发货，当前状态无法直接取消';
  end if;

  for v_item in
    select product_id, quantity from public.order_items where order_id = p_order_id
  loop
    update public.products
    set stock_qty = stock_qty + v_item.quantity,
        sold_count = greatest(0, sold_count - v_item.quantity)
    where id = v_item.product_id;
  end loop;

  if v_order.payment_method = 'wallet' and v_order.payment_status = 'paid' then
    insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;

    update public.wallets
    set
      balance_myr = balance_myr + v_order.total_myr,
      total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_order.buyer_id,
      'refund',
      v_order.total_myr,
      v_wallet.balance_myr,
      'order',
      v_order.id,
      '买家取消订单，原路退回钱包：' || v_order.order_number,
      auth.uid()
    );
    v_next_pay := 'refunded';
  elsif v_order.payment_status = 'paid' then
    v_next_pay := 'refund_pending';
  else
    v_next_pay := 'cancelled';
  end if;

  update public.orders
  set order_status = 'cancelled',
      payment_status = v_next_pay
  where id = p_order_id;

  return jsonb_build_object('success', true, 'order_status', 'cancelled', 'payment_status', v_next_pay);
end;
$$;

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
  if auth.uid() is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可执行订单审核操作';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception '未找到指定订单';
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
    set
      admin_audit_status = 'approved',
      admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid(),
      order_status = v_next_status,
      payment_status = case
        when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status = 'unpaid'
          then 'paid'
        else payment_status
      end
    where id = p_order_id;

  elsif p_action = 'flag' then
    update public.orders
    set
      admin_audit_status = 'flagged',
      admin_audit_note = case when v_note <> '' then v_note else '管理员标记风控待查' end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'reject_cancel' then
    if v_order.order_status <> 'cancelled' then
      for v_item in
        select product_id, quantity from public.order_items where order_id = p_order_id
      loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            sold_count = greatest(0, sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
    end if;

    if v_order.payment_method = 'wallet' and v_order.payment_status in ('paid', 'refund_pending') then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;

      update public.wallets
      set
        balance_myr = balance_myr + v_order.total_myr,
        total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id,
        'refund',
        v_order.total_myr,
        v_wallet.balance_myr,
        'order',
        v_order.id,
        '管理员驳回订单，退回钱包：' || v_order.order_number,
        auth.uid()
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
    set
      order_status = 'cancelled',
      payment_status = v_next_pay,
      admin_audit_status = 'rejected',
      admin_audit_note = case when v_note <> '' then v_note else '管理员审核驳回并取消订单' end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'mark_refunded' then
    if v_order.payment_method = 'wallet' and v_order.payment_status in ('paid', 'refund_pending') then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;

      update public.wallets
      set
        balance_myr = balance_myr + v_order.total_myr,
        total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;

      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id,
        'refund',
        v_order.total_myr,
        v_wallet.balance_myr,
        'order',
        v_order.id,
        '管理员确认退款至钱包：' || v_order.order_number,
        auth.uid()
      );
    end if;

    update public.orders
    set
      payment_status = 'refunded',
      order_status = 'cancelled',
      admin_audit_status = case
        when v_order.admin_audit_status = 'pending_review' then 'approved'
        else v_order.admin_audit_status
      end,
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
        select product_id, quantity from public.order_items where order_id = p_order_id
      loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            sold_count = greatest(0, sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
    end if;

    update public.orders
    set
      order_status = v_next_status,
      payment_status = case
        when v_next_status = 'cancelled' and payment_status = 'paid' then 'refund_pending'
        when v_next_status = 'cancelled' and payment_status <> 'refunded' then 'cancelled'
        else payment_status
      end,
      courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
      tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
      shipped_at = case
        when v_next_status = 'shipped' and shipped_at is null then now()
        else shipped_at
      end,
      delivered_at = case
        when v_next_status = 'delivered' and delivered_at is null then now()
        else delivered_at
      end,
      admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;
  else
    raise exception '不支持的操作类型: %', p_action;
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    auth.uid(),
    'order_' || p_action,
    'order',
    p_order_id::text,
    '订单处理 (' || p_action || ') · ' || v_order.order_number,
    jsonb_build_object('note', v_note, 'next_status', p_next_order_status)
  );

  return jsonb_build_object('success', true, 'action', p_action);
end;
$$;

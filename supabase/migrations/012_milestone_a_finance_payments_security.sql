-- ============================================================================
-- 大马优品 MYYouPin · Milestone A (Migration 012)
-- 安全修复 + 真实支付流水架构 + 平台/代理/商家三级佣金分账结算体系
-- ============================================================================

-- 1. 扩展 orders 防重幂等键
alter table public.orders
  add column if not exists idempotency_key text;

create unique index if not exists idx_orders_buyer_merchant_idempotency
  on public.orders(buyer_id, merchant_id, idempotency_key)
  where idempotency_key is not null;

-- 2. 安全修复：orders 表 BEFORE UPDATE 特权列保护触发器
--    阻止非 super_admin 且非系统受控 RPC 直接篡改订单金额、付款状态、审核字段或绕过库存回退直接改状态
create or replace function public.protect_order_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role public.user_role;
  v_jwt_role text;
begin
  if current_setting('app.allow_order_mutation', true) = 'true' then
    return new;
  end if;

  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
  if v_jwt_role = 'service_role' then
    return new;
  end if;
  if auth.uid() is null and v_jwt_role is null then
    return new;
  end if;

  v_caller_role := public.get_my_role();
  if v_caller_role = 'super_admin' then
    return new;
  end if;

  -- 非超管与非受控 RPC 严禁修改任何核心账务与审核列
  if new.buyer_id is distinct from old.buyer_id
     or new.merchant_id is distinct from old.merchant_id
     or new.agent_team_id is distinct from old.agent_team_id
     or new.subtotal_myr is distinct from old.subtotal_myr
     or new.shipping_fee_myr is distinct from old.shipping_fee_myr
     or new.discount_myr is distinct from old.discount_myr
     or new.total_myr is distinct from old.total_myr
     or new.voucher_code is distinct from old.voucher_code
     or new.payment_method is distinct from old.payment_method
     or new.payment_status is distinct from old.payment_status
     or new.admin_audit_status is distinct from old.admin_audit_status
     or new.admin_audit_note is distinct from old.admin_audit_note
     or new.admin_audited_at is distinct from old.admin_audited_at
     or new.admin_audited_by is distinct from old.admin_audited_by
     or new.idempotency_key is distinct from old.idempotency_key then
    raise exception '安全限制：禁止直接篡改订单金额、付款状态、归属关系或平台审核记录';
  end if;

  if new.order_status is distinct from old.order_status then
    raise exception '安全限制：请通过受控订单流转接口更新订单状态（以确保库存与资金同步）';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_order_privileged_columns on public.orders;
create trigger trg_protect_order_privileged_columns
  before update on public.orders
  for each row execute function public.protect_order_privileged_columns();

-- 3. 支付网关配置表 (payment_gateway_configs)
create table if not exists public.payment_gateway_configs (
  code text primary key,
  display_name text not null,
  category text not null check (category in ('wallet', 'cod', 'online_banking', 'ewallet', 'card', 'cash_otc', 'manual_bank')),
  is_enabled boolean not null default true,
  gateway_configured boolean not null default false,
  provider_name text not null default 'Pending Configuration',
  instructions text not null default '',
  sort_order integer not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_payment_gateway_configs_updated_at on public.payment_gateway_configs;
create trigger trg_payment_gateway_configs_updated_at
  before update on public.payment_gateway_configs
  for each row execute function public.set_updated_at();

alter table public.payment_gateway_configs enable row level security;

drop policy if exists "payment_gateway_configs_public_read" on public.payment_gateway_configs;
create policy "payment_gateway_configs_public_read"
on public.payment_gateway_configs for select
using (true);

drop policy if exists "payment_gateway_configs_admin_manage" on public.payment_gateway_configs;
create policy "payment_gateway_configs_admin_manage"
on public.payment_gateway_configs for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

insert into public.payment_gateway_configs (code, display_name, category, is_enabled, gateway_configured, provider_name, instructions, sort_order)
values
  ('wallet', '大马优品钱包余额 (MYYouPin Wallet)', 'wallet', true, true, 'MYYouPin Internal Ledger', '使用站内可用余额实时扣款支付', 1),
  ('fpx', 'FPX Online Banking 网上银行', 'online_banking', true, false, '待配置 FPX / Billplz / ToyyibPay API 密钥', '如网关未就绪，可先转账并提交参考号等待平台财务核对', 2),
  ('duitnow', 'DuitNow QR 扫码实时转账', 'online_banking', true, false, '待配置 DuitNow 商户接口', '转账至平台对公账户并填写 DuitNow Reference No.', 3),
  ('tng', 'Touch ''n Go eWallet', 'ewallet', true, false, '待配置 TNG / eWallet 网关密钥', '等待商户密钥配置或财务核对收款凭证', 4),
  ('grabpay', 'GrabPay 电子钱包', 'ewallet', true, false, '待配置 GrabPay / Stripe 网关密钥', '等待商户密钥配置或财务核对收款凭证', 5),
  ('boost', 'Boost eWallet', 'ewallet', true, false, '待配置 Boost Pay 网关密钥', '等待商户密钥配置或财务核对收款凭证', 6),
  ('maybank', 'Maybank2u / MAE', 'online_banking', true, false, '待配置 Maybank / FPX 网关', '汇款后请提交转账参考号', 7),
  ('cimb', 'CIMB Clicks / OCTO', 'online_banking', true, false, '待配置 CIMB / FPX 网关', '汇款后请提交转账参考号', 8),
  ('visa', 'VISA 信用卡 / 扣账卡', 'card', true, false, '待配置 Stripe / iPay88 网关密钥', '等待银行卡收单网关配置', 9),
  ('mastercard', 'Mastercard 万事达卡', 'card', true, false, '待配置 Stripe / iPay88 网关密钥', '等待银行卡收单网关配置', 10),
  ('amex', 'American Express', 'card', true, false, '待配置 Stripe 网关密钥', '等待银行卡收单网关配置', 11),
  ('unionpay', 'UnionPay 银联卡', 'card', true, false, '待配置 UnionPay / iPay88 网关密钥', '等待银行卡收单网关配置', 12),
  ('gpay', 'Google Pay', 'card', true, false, '待配置 Stripe 网关密钥', '等待网关配置', 13),
  ('applepay', 'Apple Pay', 'card', true, false, '待配置 Stripe 网关密钥', '等待网关配置', 14),
  ('7eleven', '7-Eleven 便利店现金代收', 'cash_otc', true, false, '待配置 MOLPay / Razer Merchant 密钥', '等待便利店代收通道配置', 15),
  ('kkmart', 'KK Super Mart 门店代收', 'cash_otc', true, false, '待配置线下代收网关密钥', '等待门店代收通道配置', 16),
  ('bank_transfer', '银行对公转账 (Bank Transfer)', 'manual_bank', true, false, '平台财务人工核验入账', '请在付款页面填写银行转账单号，经平台财务核实后放行订单', 17),
  ('cod', '货到付款 (Cash on Delivery)', 'cod', true, true, '物流签收代收货款', '签收包裹时向快递员现金/扫码支付', 18)
on conflict (code) do nothing;

-- 4. 支付交易流水表 (payment_transactions) —— 禁止前端伪造付款成功
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  payment_ref text not null unique,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  order_ids uuid[] not null default '{}',
  payment_method text not null,
  amount_myr numeric(12,2) not null check (amount_myr >= 0),
  currency text not null default 'MYR',
  status text not null default 'pending'
    check (status in ('pending', 'awaiting_verification', 'paid', 'failed', 'expired', 'refunded')),
  gateway_provider text not null default '',
  gateway_tx_id text not null default '',
  proof_note text not null default '',
  proof_url text,
  failure_reason text not null default '',
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  webhook_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_tx_buyer on public.payment_transactions(buyer_id, created_at desc);
create index if not exists idx_payment_tx_status on public.payment_transactions(status, created_at desc);

drop trigger if exists trg_payment_transactions_updated_at on public.payment_transactions;
create trigger trg_payment_transactions_updated_at
  before update on public.payment_transactions
  for each row execute function public.set_updated_at();

alter table public.payment_transactions enable row level security;

drop policy if exists "payment_transactions_select_own_or_admin" on public.payment_transactions;
create policy "payment_transactions_select_own_or_admin"
on public.payment_transactions for select
using (buyer_id = auth.uid() or public.get_my_role() = 'super_admin');

-- 5. 佣金规则表 (commission_rules) —— 由超级管理员配置，不允许系统随意编造
create table if not exists public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('global', 'agent_team', 'merchant')),
  agent_team_id uuid references public.agent_teams(id) on delete cascade,
  merchant_id uuid references public.merchants(id) on delete cascade,
  platform_commission_pct numeric(5,2) not null default 0 check (platform_commission_pct >= 0 and platform_commission_pct <= 50),
  agent_commission_pct numeric(5,2) not null default 0 check (agent_commission_pct >= 0 and agent_commission_pct <= 50),
  is_active boolean not null default true,
  note text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_commission_rules_merchant_unique
  on public.commission_rules(merchant_id) where scope_type = 'merchant' and merchant_id is not null;
create unique index if not exists idx_commission_rules_team_unique
  on public.commission_rules(agent_team_id) where scope_type = 'agent_team' and agent_team_id is not null;

drop trigger if exists trg_commission_rules_updated_at on public.commission_rules;
create trigger trg_commission_rules_updated_at
  before update on public.commission_rules
  for each row execute function public.set_updated_at();

alter table public.commission_rules enable row level security;

drop policy if exists "commission_rules_select_scoped" on public.commission_rules;
create policy "commission_rules_select_scoped"
on public.commission_rules for select
using (
  public.get_my_role() = 'super_admin'
  or scope_type = 'global'
  or (public.get_my_role() = 'agent_admin' and agent_team_id = public.get_my_agent_team_id())
  or (public.get_my_role() = 'merchant' and merchant_id = public.get_my_merchant_id())
);

drop policy if exists "commission_rules_admin_manage" on public.commission_rules;
create policy "commission_rules_admin_manage"
on public.commission_rules for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 6. 订单独立财务分账表 (order_financials) —— 仅受控 RPC 写入，严禁模拟销量污染
create table if not exists public.order_financials (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete restrict,
  agent_team_id uuid references public.agent_teams(id) on delete set null,
  gross_amount_myr numeric(12,2) not null check (gross_amount_myr >= 0),
  platform_commission_pct numeric(5,2) not null default 0,
  platform_commission_myr numeric(12,2) not null default 0,
  agent_commission_pct numeric(5,2) not null default 0,
  agent_commission_myr numeric(12,2) not null default 0,
  merchant_net_myr numeric(12,2) not null default 0,
  settlement_status text not null default 'unpaid'
    check (settlement_status in ('unpaid', 'pending_settlement', 'settled', 'reversed')),
  settled_at timestamptz,
  settled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_order_financials_merchant on public.order_financials(merchant_id, created_at desc);
create index if not exists idx_order_financials_team on public.order_financials(agent_team_id, created_at desc);
create index if not exists idx_order_financials_status on public.order_financials(settlement_status, created_at desc);

drop trigger if exists trg_order_financials_updated_at on public.order_financials;
create trigger trg_order_financials_updated_at
  before update on public.order_financials
  for each row execute function public.set_updated_at();

alter table public.order_financials enable row level security;

drop policy if exists "order_financials_select_scoped" on public.order_financials;
create policy "order_financials_select_scoped"
on public.order_financials for select
using (
  public.get_my_role() = 'super_admin'
  or merchant_id = public.get_my_merchant_id()
  or (public.get_my_role() = 'agent_admin' and agent_team_id = public.get_my_agent_team_id())
);

-- 7. 分账计算辅助函数：按商家规则 -> 代理规则 -> 平台设置顺序读取管理员配置比例
create or replace function public.sync_order_financial_record(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_settings record;
  v_rule record;
  v_plat_pct numeric(5,2) := 0;
  v_agent_pct numeric(5,2) := 0;
  v_plat_amt numeric(12,2) := 0;
  v_agent_amt numeric(12,2) := 0;
  v_merch_amt numeric(12,2) := 0;
  v_next_status text;
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then return; end if;

  if exists (
    select 1 from public.order_financials
    where order_id = p_order_id and settlement_status in ('settled', 'reversed')
  ) then
    return;
  end if;

  select * into v_settings from public.platform_settings where id = 1;
  v_plat_pct := coalesce(v_settings.platform_commission_pct, 0);

  -- 查找商家专属规则
  select * into v_rule
  from public.commission_rules
  where scope_type = 'merchant' and merchant_id = v_order.merchant_id and is_active = true
  limit 1;

  if found then
    v_plat_pct := v_rule.platform_commission_pct;
    if v_order.agent_team_id is not null then
      v_agent_pct := v_rule.agent_commission_pct;
    end if;
  elsif v_order.agent_team_id is not null then
    select * into v_rule
    from public.commission_rules
    where scope_type = 'agent_team' and agent_team_id = v_order.agent_team_id and is_active = true
    limit 1;
    if found then
      v_plat_pct := v_rule.platform_commission_pct;
      v_agent_pct := v_rule.agent_commission_pct;
    end if;
  end if;

  v_plat_amt := round((v_order.total_myr * v_plat_pct / 100.0)::numeric, 2);
  v_agent_amt := round((v_order.total_myr * v_agent_pct / 100.0)::numeric, 2);
  v_merch_amt := greatest(0, v_order.total_myr - v_plat_amt - v_agent_amt);

  if v_order.order_status = 'cancelled' then
    v_next_status := 'reversed';
  elsif v_order.payment_status = 'paid' then
    v_next_status := 'pending_settlement';
  else
    v_next_status := 'unpaid';
  end if;

  insert into public.order_financials (
    order_id, merchant_id, agent_team_id, gross_amount_myr,
    platform_commission_pct, platform_commission_myr,
    agent_commission_pct, agent_commission_myr,
    merchant_net_myr, settlement_status
  )
  values (
    v_order.id, v_order.merchant_id, v_order.agent_team_id, v_order.total_myr,
    v_plat_pct, v_plat_amt, v_agent_pct, v_agent_amt, v_merch_amt, v_next_status
  )
  on conflict (order_id) do update
  set
    gross_amount_myr = excluded.gross_amount_myr,
    platform_commission_pct = excluded.platform_commission_pct,
    platform_commission_myr = excluded.platform_commission_myr,
    agent_commission_pct = excluded.agent_commission_pct,
    agent_commission_myr = excluded.agent_commission_myr,
    merchant_net_myr = excluded.merchant_net_myr,
    settlement_status = case
      when public.order_financials.settlement_status = 'settled' then 'settled'
      else excluded.settlement_status
    end;
end;
$$;

-- 为历史有效订单回填 order_financials
do $$
declare
  v_ord record;
begin
  for v_ord in select id from public.orders loop
    perform public.sync_order_financial_record(v_ord.id);
  end loop;
end $$;

-- 8. 结算 RPC：将已送达且已付款订单分账入账到商家与代理钱包（严格防重复结算）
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
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  if public.get_my_role() <> 'super_admin'
     and current_setting('app.allow_delivery_settlement', true) is distinct from 'true' then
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
      'order', p_order_id, '订单货款结算入账：' || v_order.order_number, auth.uid()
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
        'order', p_order_id, '代理团队佣金结算入账：' || v_order.order_number, auth.uid()
      );
    end if;
  end if;

  update public.order_financials
  set settlement_status = 'settled',
      settled_at = now(),
      settled_by = auth.uid()
  where id = v_fin.id;

  return jsonb_build_object('success', true, 'merchant_net_myr', v_fin.merchant_net_myr, 'agent_commission_myr', v_fin.agent_commission_myr);
end;
$$;

revoke all on function public.settle_order_financials(uuid) from public;
grant execute on function public.settle_order_financials(uuid) to authenticated;

-- 9. 升级 place_order：支持幂等键 + 严禁外部网关未验证即标为已付款
drop function if exists public.place_order(uuid, jsonb, text, text, text);
create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_voucher_code text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_buyer_id uuid;
  v_buyer_status public.account_status;
  v_existing_orders jsonb;
  v_cart_id uuid;
  v_settings record;
  v_voucher public.vouchers%rowtype;
  v_voucher_id uuid;
  v_voucher_code text := null;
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
  v_order_ids uuid[] := '{}';
  v_order_number text;
  v_subtotal numeric(12,2);
  v_shipping_fee numeric(12,2);
  v_total numeric(12,2);
  v_grand_total numeric(12,2) := 0;
  v_created_orders jsonb := '[]'::jsonb;
  v_order_status public.order_status;
  v_payment_status text;
  v_pay_tx_status text;
  v_payment_ref text;
  v_gateway_enabled boolean := true;
  v_gateway_provider text := 'External Gateway';
  v_item_count integer := 0;
  v_merchant_count integer := 0;
  v_merchant_idx integer := 0;
  v_wallet public.wallets%rowtype;
  v_clean_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);
  perform set_config('app.allow_order_mutation', 'true', true);

  v_buyer_id := auth.uid();
  if v_buyer_id is null then raise exception '请先登录后再下单'; end if;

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

  select account_status into v_buyer_status from public.profiles where id = v_buyer_id;
  if v_buyer_status is distinct from 'active' then raise exception '当前账号状态不可下单'; end if;

  if p_shipping_snapshot is null or coalesce(p_shipping_snapshot->>'recipient_name', '') = '' then
    raise exception '请提供完整的马来西亚收货地址';
  end if;
  if coalesce(p_shipping_snapshot->>'postcode', '') !~ '^\d{5}$' then
    raise exception '马来西亚邮编必须为 5 位数字';
  end if;

  v_state := coalesce(p_shipping_snapshot->>'state', 'W.P. Kuala Lumpur');
  v_is_east := v_state in ('Sabah', 'Sarawak', 'W.P. Labuan');

  select id into v_cart_id from public.carts where buyer_id = v_buyer_id;
  if v_cart_id is null then raise exception '购物车不存在或为空'; end if;

  select count(*) into v_item_count from public.cart_items where cart_id = v_cart_id;
  if v_item_count = 0 then raise exception '购物车为空，无法创建订单'; end if;

  select coalesce(sum(p.price_myr * ci.quantity), 0), count(distinct p.merchant_id)
  into v_cart_total, v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = v_cart_id;

  if nullif(trim(coalesce(p_voucher_code, '')), '') is not null then
    select * into v_voucher
    from public.vouchers
    where upper(code) = upper(trim(p_voucher_code)) and is_active = true
    for update;

    if not found then raise exception '优惠码无效或已停用'; end if;
    if v_voucher.starts_at > now() then raise exception '该优惠券尚未开始生效'; end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at < now() then raise exception '该优惠券已过期'; end if;
    if v_voucher.usage_limit is not null and v_voucher.used_count >= v_voucher.usage_limit then raise exception '该优惠券已被领完'; end if;
    if v_cart_total < v_voucher.min_spend_myr then raise exception '未达到优惠券最低消费门槛 RM %', v_voucher.min_spend_myr; end if;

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
    v_voucher_id := v_voucher.id;
    v_voucher_code := upper(v_voucher.code);
    v_remaining_discount := v_total_discount;
  end if;

  select * into v_settings from public.platform_settings where id = 1;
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
    -- 外部支付渠道（FPX/DuitNow/TNG/Grab/Boost/Card/银行转账等）严禁虚假标记成功，统一进入真实待付款收银台
    v_order_status := 'pending';
    v_payment_status := 'unpaid';
    v_pay_tx_status := 'pending';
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
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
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
      order_number, buyer_id, merchant_id, agent_team_id, shipping_address_id,
      shipping_snapshot, payment_method, payment_status, order_status,
      subtotal_myr, shipping_fee_myr, discount_myr, voucher_code, total_myr, notes, idempotency_key
    )
    values (
      v_order_number, v_buyer_id, v_merchant_rec.merchant_id, v_merchant_rec.agent_team_id, p_address_id,
      p_shipping_snapshot, coalesce(p_payment_method, 'fpx'), v_payment_status, v_order_status,
      v_subtotal, v_shipping_fee, v_order_discount,
      v_voucher_code,
      v_total, coalesce(p_notes, ''), v_clean_idem
    )
    returning id into v_order_id;

    v_order_ids := array_append(v_order_ids, v_order_id);

    for v_item_rec in
      select ci.quantity, p.id as product_id, p.name, p.price_myr
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
    loop
      insert into public.order_items (
        order_id, product_id, merchant_id, product_name_snapshot,
        unit_price_myr, quantity, line_total_myr
      )
      values (
        v_order_id, v_item_rec.product_id, v_merchant_rec.merchant_id, v_item_rec.name,
        v_item_rec.price_myr, v_item_rec.quantity, v_item_rec.price_myr * v_item_rec.quantity
      );

      update public.products
      set stock_qty = stock_qty - v_item_rec.quantity,
          actual_sold_count = actual_sold_count + v_item_rec.quantity,
          sold_count = actual_sold_count + v_item_rec.quantity
      where id = v_item_rec.product_id;
    end loop;

    perform public.sync_order_financial_record(v_order_id);

    v_created_orders := v_created_orders || jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'merchant_id', v_merchant_rec.merchant_id,
      'total_myr', v_total
    );
  end loop;

  if p_payment_method = 'wallet' then
    insert into public.wallets (user_id) values (v_buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_buyer_id for update;

    if v_wallet.balance_myr < v_grand_total then
      raise exception '钱包余额不足（当前 RM %，本单应付 RM %），请先充值或更换其他支付方式', v_wallet.balance_myr, v_grand_total;
    end if;

    update public.wallets
    set balance_myr = balance_myr - v_grand_total,
        total_spent_myr = total_spent_myr + v_grand_total
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      v_buyer_id, 'purchase', -v_grand_total, v_wallet.balance_myr, 'order',
      '钱包余额结账消费（共 ' || v_merchant_count || ' 笔订单）', v_buyer_id
    );
  end if;

  v_payment_ref := 'PAY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.payment_transactions (
    payment_ref, buyer_id, order_ids, payment_method, amount_myr, status, gateway_provider
  )
  values (
    v_payment_ref,
    v_buyer_id,
    v_order_ids,
    coalesce(p_payment_method, 'fpx'),
    v_grand_total,
    v_pay_tx_status,
    v_gateway_provider
  );

  if v_has_voucher and v_voucher_id is not null then
    update public.vouchers set used_count = used_count + 1 where id = v_voucher_id;
  end if;

  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object(
    'success', true,
    'orders', v_created_orders,
    'payment_ref', v_payment_ref,
    'payment_status', v_payment_status,
    'requires_payment_step', (p_payment_method not in ('wallet', 'cod'))
  );
end;
$$;

grant execute on function public.place_order(uuid, jsonb, text, text, text, text) to authenticated;

-- 10. 受控的商家订单流转 RPC + 支付验证 RPC + 确认收货自动触发分账准备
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

  if v_order.order_status = 'cancelled' then
    raise exception '已取消订单不可再次变更状态';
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
    for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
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

-- 买家提交转账凭证 / 改用钱包付款（针对待支付订单）
create or replace function public.submit_payment_proof(
  p_payment_ref text,
  p_proof_note text,
  p_proof_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.payment_transactions%rowtype;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  select * into v_tx from public.payment_transactions
  where payment_ref = p_payment_ref and buyer_id = auth.uid()
  for update;
  if not found then raise exception '未找到该付款单'; end if;
  if v_tx.status = 'paid' then raise exception '该笔订单已完成付款'; end if;
  if trim(coalesce(p_proof_note, '')) = '' then raise exception '请填写转账参考号或付款凭证说明'; end if;

  update public.payment_transactions
  set
    status = 'awaiting_verification',
    proof_note = trim(p_proof_note),
    proof_url = nullif(trim(coalesce(p_proof_url, '')), '')
  where id = v_tx.id;

  return jsonb_build_object('success', true, 'status', 'awaiting_verification');
end;
$$;

revoke all on function public.submit_payment_proof(text, text, text) from public;
grant execute on function public.submit_payment_proof(text, text, text) to authenticated;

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
      verified_at = now()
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

-- 超级管理员核实外部付款凭证入账 / 驳回失败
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
  v_admin uuid := auth.uid();
  v_tx public.payment_transactions%rowtype;
  v_oid uuid;
  v_note text := trim(coalesce(p_note, ''));
begin
  perform set_config('app.allow_order_mutation', 'true', true);

  if v_admin is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可核验付款凭证';
  end if;
  if p_decision not in ('paid', 'failed') then
    raise exception '无效的核验结果';
  end if;

  select * into v_tx from public.payment_transactions where id = p_payment_id for update;
  if not found then raise exception '未找到该支付流水'; end if;
  if v_tx.status = 'paid' then raise exception '该支付单已入账，不可重复核销'; end if;

  if p_decision = 'paid' then
    update public.payment_transactions
    set status = 'paid', verified_by = v_admin, verified_at = now(), failure_reason = ''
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
    set status = 'failed', verified_by = v_admin, verified_at = now(),
        failure_reason = case when v_note <> '' then v_note else '未查到对应收款凭证' end
    where id = v_tx.id;
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_admin, 'payment_verify_' || p_decision, 'payment_transaction', v_tx.id::text,
    '支付核验 (' || p_decision || ') · ' || v_tx.payment_ref || ' · RM ' || v_tx.amount_myr,
    jsonb_build_object('note', v_note)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$$;

revoke all on function public.admin_verify_payment_transaction(uuid, text, text) from public;
grant execute on function public.admin_verify_payment_transaction(uuid, text, text) to authenticated;

-- 更新 cancel_buyer_order, confirm_buyer_delivery, admin_process_order 设置 allow_order_mutation 并联动财务分账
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

  for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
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
  perform public.sync_order_financial_record(p_order_id);
  return jsonb_build_object('success', true, 'order_status', 'cancelled', 'payment_status', v_next_pay);
end;
$$;

create or replace function public.confirm_buyer_delivery(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
begin
  perform set_config('app.allow_order_mutation', 'true', true);
  perform set_config('app.allow_delivery_settlement', 'true', true);

  if auth.uid() is null then raise exception '请先登录'; end if;

  select * into v_order from public.orders where id = p_order_id and buyer_id = auth.uid() for update;
  if not found then raise exception '未找到该订单或无权操作'; end if;

  if v_order.order_status <> 'shipped' then
    raise exception '仅已发货订单可确认收货';
  end if;

  update public.orders
  set order_status = 'delivered',
      payment_status = 'paid',
      delivered_at = now()
  where id = p_order_id;

  perform public.sync_order_financial_record(p_order_id);
  perform public.settle_order_financials(p_order_id);

  return jsonb_build_object('success', true, 'order_status', 'delivered');
end;
$$;

-- 更新 admin_process_order 同步财务分账并在确认送达时可联动结算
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
      for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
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

  elsif p_action = 'mark_refunded' then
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
      for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            actual_sold_count = greatest(0, actual_sold_count - v_item.quantity),
            sold_count = greatest(0, actual_sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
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

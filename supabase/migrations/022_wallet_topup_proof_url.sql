-- ============================================================================
-- 大马优品 MYYouPin · 022: 资金钱包充值同步支付网关收款与转账截图凭证字段
-- 说明：本迁移幂等安全，可直接粘贴至 Supabase SQL Editor 执行。
-- ============================================================================

alter table public.wallet_topups
  add column if not exists proof_url text;

drop function if exists public.submit_wallet_topup(numeric, text, text, text);

create or replace function public.submit_wallet_topup(
  p_amount_myr numeric,
  p_payment_method text default 'fpx',
  p_reference_no text default '',
  p_user_note text default '',
  p_proof_url text default null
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

  if p_amount_myr is null or p_amount_myr < 1 or p_amount_myr > 50000 then
    raise exception '单笔充值金额须在 RM 1.00 至 RM 50,000.00 之间';
  end if;

  insert into public.wallets (user_id) values (v_uid) on conflict (user_id) do nothing;

  insert into public.wallet_topups (
    user_id, amount_myr, payment_method, reference_no, user_note, proof_url
  )
  values (
    v_uid,
    round(p_amount_myr::numeric, 2),
    coalesce(nullif(trim(p_payment_method), ''), 'fpx'),
    trim(coalesce(p_reference_no, '')),
    trim(coalesce(p_user_note, '')),
    nullif(trim(coalesce(p_proof_url, '')), '')
  )
  returning * into v_topup;

  return jsonb_build_object('success', true, 'topup', to_jsonb(v_topup));
end;
$$;

revoke all on function public.submit_wallet_topup(numeric, text, text, text, text) from public;
grant execute on function public.submit_wallet_topup(numeric, text, text, text, text) to authenticated;

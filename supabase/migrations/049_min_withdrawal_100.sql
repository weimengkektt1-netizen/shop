-- 049_min_withdrawal_100.sql
-- 将平台单笔最低提现金额从 RM 10.00 调整为 RM 100.00（保持双钱包隔离逻辑不变）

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
  if v_amt < 100 or v_amt > 50000 then
    raise exception '单笔提现金额须在 RM 100.00 至 RM 50,000.00 之间';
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

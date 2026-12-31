import { assertSupabaseConfigured } from '../lib/supabase.js';
import {
  MIN_WITHDRAWAL_MYR,
  MAX_WITHDRAWAL_MYR,
  validateWithdrawalAmount,
} from '../lib/constants.js';

export { MIN_WITHDRAWAL_MYR, MAX_WITHDRAWAL_MYR, validateWithdrawalAmount };

export const WALLET_TX_LABELS = {
  topup: '进货钱包充值入账',
  purchase: '订单余额消费',
  sourcing_purchase: '选品库采购扣款',
  refund: '订单退款退回',
  withdrawal: '卖货收益提现冻结',
  withdrawal_refund: '提现驳回退回收益',
  admin_credit: '平台后台加款',
  admin_debit: '平台后台扣款',
  freeze: '资金冻结',
  unfreeze: '资金解冻',
  settlement: '卖货收益结算入账',
  commission: '代理佣金收益入账',
};

export const WALLET_BUCKET_LABELS = {
  recharge: '进货充值钱包',
  earnings: '卖货收益钱包',
};

export function resolveWalletBucket(tx) {
  if (tx?.wallet_bucket === 'earnings' || tx?.wallet_bucket === 'recharge') {
    return tx.wallet_bucket;
  }
  if (['settlement', 'commission', 'withdrawal', 'withdrawal_refund'].includes(tx?.tx_type)) {
    return 'earnings';
  }
  return 'recharge';
}

export const TOPUP_STATUS_LABELS = {
  pending: '待平台审核',
  approved: '已入账',
  rejected: '已驳回',
};

export async function fetchMyWallet(userId) {
  if (!userId) return null;
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallets')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (
    data || {
      user_id: userId,
      balance_myr: 0,
      frozen_myr: 0,
      earnings_balance_myr: 0,
      earnings_frozen_myr: 0,
      total_earnings_myr: 0,
      total_recharged_myr: 0,
      total_spent_myr: 0,
      total_withdrawn_myr: 0,
    }
  );
}

export async function fetchMyWalletTransactions(userId, limit = 50) {
  if (!userId) return [];
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallet_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchMyTopups(userId) {
  if (!userId) return [];
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallet_topups')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchMyWithdrawals(userId) {
  if (!userId) return [];
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallet_withdrawals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

const SLIP_MARKER_RE = /\s*\[SLIP:(https?:\/\/[^\]]+)\]/i;

export function extractTopupProof(topup) {
  const directUrl = topup?.proof_url?.trim() || '';
  const rawNote = topup?.user_note || '';
  const match = rawNote.match(SLIP_MARKER_RE);
  const proofUrl = directUrl || (match ? match[1] : '');
  const cleanNote = rawNote.replace(SLIP_MARKER_RE, '').trim();
  return { proofUrl, cleanNote };
}

export async function submitTopupRequest({
  amount_myr,
  payment_method = 'fpx',
  reference_no = '',
  user_note = '',
  proof_url = '',
}) {
  const client = assertSupabaseConfigured();
  const cleanProof = (proof_url || '').trim();
  const cleanNote = (user_note || '').trim();

  if (cleanProof) {
    const { data, error } = await client.rpc('submit_wallet_topup', {
      p_amount_myr: Number(amount_myr),
      p_payment_method: payment_method,
      p_reference_no: reference_no,
      p_user_note: cleanNote,
      p_proof_url: cleanProof,
    });
    if (!error) return data;
    const isMissingOverload =
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      /Could not find the function/i.test(error.message || '');
    if (!isMissingOverload) throw error;
  }

  const fallbackNote = cleanProof
    ? `${cleanNote}${cleanNote ? ' ' : ''}[SLIP:${cleanProof}]`
    : cleanNote;

  const { data, error } = await client.rpc('submit_wallet_topup', {
    p_amount_myr: Number(amount_myr),
    p_payment_method: payment_method,
    p_reference_no: reference_no,
    p_user_note: fallbackNote,
  });
  if (error) throw error;
  return data;
}

export async function submitWithdrawalRequest({
  amount_myr,
  bank_name,
  bank_account_no,
  bank_holder_name,
  user_note = '',
}) {
  const check = validateWithdrawalAmount(amount_myr);
  if (!check.valid) {
    throw new Error(check.error);
  }
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('submit_wallet_withdrawal', {
    p_amount_myr: check.amount,
    p_bank_name: bank_name,
    p_bank_account_no: bank_account_no,
    p_bank_holder_name: bank_holder_name,
    p_user_note: user_note,
  });
  if (error) throw error;
  return data;
}

export async function spendSourcingWallet({
  amount_myr,
  reference_type = 'sourcing',
  reference_id = null,
  note = '选品库采购商品扣款',
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('spend_sourcing_wallet', {
    p_amount_myr: Number(amount_myr),
    p_reference_type: reference_type,
    p_reference_id: reference_id,
    p_note: note,
  });
  if (error) throw error;
  return data;
}

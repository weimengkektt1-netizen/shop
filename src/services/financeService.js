import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export const PAYMENT_TX_STATUS_LABELS = {
  pending: '待付款',
  awaiting_verification: '待财务核验凭证',
  paid: '已实付入账',
  failed: '付款失败 / 已驳回',
  expired: '已过期',
  refunded: '已退款',
};

export const SETTLEMENT_STATUS_LABELS = {
  unpaid: '待买家付款',
  pending_settlement: '待结算（订单进行中）',
  settled: '已结算入账钱包',
  reversed: '已退单冲正',
};

export async function fetchPaymentGatewayConfigs() {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('payment_gateway_configs')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function updatePaymentGatewayConfigAdmin(code, patch, adminId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('payment_gateway_configs')
    .update({
      is_enabled: Boolean(patch.is_enabled),
      gateway_configured: Boolean(patch.gateway_configured),
      provider_name: patch.provider_name?.trim() || 'Pending Configuration',
      instructions: patch.instructions?.trim() || '',
      updated_by: adminId,
    })
    .eq('code', code)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchPaymentTransactionByRef(paymentRef) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('payment_transactions')
    .select('*')
    .eq('payment_ref', paymentRef)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function submitPaymentProofViaRpc({ paymentRef, proofNote, proofUrl = null }) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('submit_payment_proof', {
    p_payment_ref: paymentRef,
    p_proof_note: proofNote,
    p_proof_url: proofUrl,
  });
  if (error) throw error;
  return data;
}

export async function payPendingWithWalletViaRpc(paymentRef) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('pay_pending_transaction_with_wallet', {
    p_payment_ref: paymentRef,
  });
  if (error) throw error;
  return data;
}

export async function fetchAllPaymentTransactionsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('payment_transactions')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const rows = data || [];
  const buyerIds = [...new Set(rows.map((r) => r.buyer_id).filter(Boolean))];
  let map = {};
  if (buyerIds.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, full_name, email, phone')
      .in('id', buyerIds);
    map = Object.fromEntries((profs || []).map((p) => [p.id, p]));
  }
  return rows.map((r) => ({ ...r, buyerProfile: map[r.buyer_id] || null }));
}

export async function verifyPaymentTransactionAdmin(paymentId, decision, note = '') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_verify_payment_transaction', {
    p_payment_id: paymentId,
    p_decision: decision,
    p_note: note,
  });
  if (error) throw error;
  return data;
}

export async function fetchOrderFinancialsScoped({ merchantId = null, agentTeamId = null } = {}) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('order_financials')
    .select(
      `
      *,
      orders ( id, order_number, order_status, payment_status, payment_method, created_at, delivered_at ),
      merchants ( id, store_name ),
      agent_teams ( id, name, code )
    `
    )
    .order('created_at', { ascending: false });

  if (merchantId) query = query.eq('merchant_id', merchantId);
  if (agentTeamId) query = query.eq('agent_team_id', agentTeamId);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function settleOrderFinancialsAdmin(orderId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('settle_order_financials', {
    p_order_id: orderId,
  });
  if (error) throw error;
  return data;
}

export async function fetchCommissionRules() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('commission_rules')
    .select(
      `
      *,
      agent_teams ( id, name, code ),
      merchants ( id, store_name )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveCommissionRuleAdmin(payload, adminId) {
  const client = assertSupabaseConfigured();
  const row = {
    scope_type: payload.scope_type,
    agent_team_id: payload.scope_type === 'agent_team' ? payload.agent_team_id : null,
    merchant_id: payload.scope_type === 'merchant' ? payload.merchant_id : null,
    platform_commission_pct: Number(payload.platform_commission_pct || 0),
    agent_commission_pct: Number(payload.agent_commission_pct || 0),
    is_active: Boolean(payload.is_active ?? true),
    note: payload.note?.trim() || '',
    updated_by: adminId,
  };

  if (payload.id) {
    const { data, error } = await client
      .from('commission_rules')
      .update(row)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await client
    .from('commission_rules')
    .insert(row)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCommissionRuleAdmin(ruleId) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('commission_rules').delete().eq('id', ruleId);
  if (error) throw error;
}

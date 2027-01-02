import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';
import { validateMediaUpload } from '../lib/uploadValidation.js';
import { compressImageForUpload } from '../lib/imageCompression.js';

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
  const payload = {
    is_enabled: Boolean(patch.is_enabled),
    gateway_configured: Boolean(patch.gateway_configured),
    provider_name: patch.provider_name?.trim() || 'Pending Configuration',
    instructions: patch.instructions?.trim() || '',
    updated_by: adminId,
  };
  if (patch.display_name !== undefined) {
    payload.display_name = patch.display_name.trim() || code.toUpperCase();
  }
  if (patch.bank_name !== undefined) payload.bank_name = patch.bank_name.trim();
  if (patch.account_number !== undefined) payload.account_number = patch.account_number.trim();
  if (patch.account_holder !== undefined) payload.account_holder = patch.account_holder.trim();
  if (patch.qr_code_url !== undefined) payload.qr_code_url = patch.qr_code_url.trim();

  const { data, error } = await client
    .from('payment_gateway_configs')
    .update(payload)
    .eq('code', code)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export const CUSTOMER_SERVICE_TOPUP_CODE = 'customer_service';

export function buildTopupSupportRedirectUrl(rawUrl, amountMyr) {
  const cleanUrl = String(rawUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return '';

  const num = Number(amountMyr);
  const amountText =
    Number.isFinite(num) && num > 0
      ? Number.isInteger(num)
        ? String(num)
        : num.toFixed(2)
      : '';

  if (/\{amount\}|%7Bamount%7D/i.test(cleanUrl)) {
    return cleanUrl.replace(/\{amount\}|%7Bamount%7D/gi, encodeURIComponent(amountText));
  }

  try {
    const parsed = new URL(cleanUrl);
    const host = parsed.hostname.toLowerCase();
    const isWhatsApp = host === 'wa.me' || host.endsWith('whatsapp.com');
    if (isWhatsApp && !parsed.searchParams.has('text')) {
      const msg = amountText ? `你好我需要充值 RM ${amountText}` : '你好我需要充值';
      parsed.searchParams.set('text', msg);
      return parsed.toString();
    }
    return parsed.toString();
  } catch {
    return cleanUrl;
  }
}

export async function fetchTopupSupportUrl() {
  if (!isSupabaseConfigured || !supabase) return '';
  const { data, error } = await supabase
    .from('payment_gateway_configs')
    .select('instructions')
    .eq('code', CUSTOMER_SERVICE_TOPUP_CODE)
    .maybeSingle();
  if (error || !data) return '';
  return String(data.instructions || '').trim();
}

export async function saveTopupSupportUrlAdmin(url, adminId) {
  const client = assertSupabaseConfigured();
  const cleanUrl = String(url || '').trim();
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('客服充值跳转网址必须以 http:// 或 https:// 开头');
  }
  const { data, error } = await client
    .from('payment_gateway_configs')
    .upsert(
      {
        code: CUSTOMER_SERVICE_TOPUP_CODE,
        display_name: '联系客服充值',
        category: 'manual_bank',
        is_enabled: false,
        gateway_configured: Boolean(cleanUrl),
        provider_name: '在线客服充值引导',
        instructions: cleanUrl,
        sort_order: 99,
        updated_by: adminId || null,
      },
      { onConflict: 'code' }
    )
    .select('instructions')
    .single();
  if (error) throw error;
  return String(data?.instructions || '').trim();
}

export async function createCustomBankGatewayAdmin(payload, adminId) {
  const client = assertSupabaseConfigured();
  const bankName = String(payload.bank_name || '').trim();
  const accountNumber = String(payload.account_number || '').trim();
  const accountHolder = String(payload.account_holder || '').trim();
  if (!bankName || !accountNumber || !accountHolder) {
    throw new Error('请填写银行名称、银行户口号码与收款人姓名');
  }

  const cleanSlug =
    String(payload.code || bankName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'custom';
  const code = payload.code?.trim()
    ? cleanSlug
    : `bank_${cleanSlug}_${Date.now().toString(36).slice(-4)}`;

  const displayName =
    String(payload.display_name || '').trim() || `${bankName} 银行转账 / 扫码付款`;

  const { data, error } = await client
    .from('payment_gateway_configs')
    .insert({
      code,
      display_name: displayName,
      category: 'manual_bank',
      is_enabled: payload.is_enabled !== false,
      gateway_configured: true,
      provider_name: `${bankName}（人工审核）`,
      bank_name: bankName,
      account_number: accountNumber,
      account_holder: accountHolder,
      qr_code_url: String(payload.qr_code_url || '').trim(),
      instructions:
        String(payload.instructions || '').trim() ||
        '请转账至上方银行户口或扫描收款二维码，付款后务必上传转账截图凭证待管理员审核。',
      sort_order: Number(payload.sort_order ?? 30),
      is_custom: true,
      updated_by: adminId,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deletePaymentGatewayAdmin(code) {
  const client = assertSupabaseConfigured();
  if (code === 'wallet') {
    throw new Error('站内钱包为系统核心资金通道，不可删除，如暂不使用请取消勾选启用。');
  }
  const { error } = await client
    .from('payment_gateway_configs')
    .delete()
    .eq('code', code);
  if (error) throw error;
}

export const deleteCustomBankGatewayAdmin = deletePaymentGatewayAdmin;

export async function uploadPaymentAssetFile(userId, file, prefix = 'slip') {
  const client = assertSupabaseConfigured();
  const preparedFile = await compressImageForUpload(file, { maxDimension: 1400, quality: 0.85 });
  const { ext, isVideo } = validateMediaUpload(preparedFile);
  if (isVideo) throw new Error('仅支持上传 JPG / PNG / WebP / GIF 格式图片');
  const path = `${userId}/${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await client.storage
    .from('payment-proofs')
    .upload(path, preparedFile, { upsert: true, contentType: preparedFile.type });
  if (error) throw error;
  const { data } = client.storage.from('payment-proofs').getPublicUrl(path);
  return data.publicUrl;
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

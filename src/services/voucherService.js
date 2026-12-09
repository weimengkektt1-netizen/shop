import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export async function fetchActiveVouchers() {
  if (!isSupabaseConfigured || !supabase) {
    return [
      {
        id: 'preview-my88',
        code: 'MY88',
        title: '全站满 RM 88 立减 RM 10',
        discount_type: 'fixed',
        discount_value: 10,
        min_spend_myr: 88,
      },
      {
        id: 'preview-welcome10',
        code: 'WELCOME10',
        title: '新客专享 9 折优惠券',
        discount_type: 'percent',
        discount_value: 10,
        min_spend_myr: 30,
        max_discount_myr: 20,
      },
    ];
  }

  const { data, error } = await supabase
    .from('vouchers')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export function previewVoucherDiscount(voucher, subtotalMYR) {
  const sub = Number(subtotalMYR || 0);
  if (!voucher) return 0;
  if (sub < Number(voucher.min_spend_myr || 0)) return 0;
  if (voucher.discount_type === 'fixed') {
    return Math.min(Number(voucher.discount_value || 0), sub);
  }
  let disc = Math.round((sub * Number(voucher.discount_value || 0)) / 100 * 100) / 100;
  if (voucher.max_discount_myr != null) {
    disc = Math.min(disc, Number(voucher.max_discount_myr));
  }
  return Math.min(disc, sub);
}

export async function validateVoucherCode(code, subtotalMYR) {
  const client = assertSupabaseConfigured();
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) throw new Error('请输入优惠码');

  const { data: voucher, error } = await client
    .from('vouchers')
    .select('*')
    .eq('code', cleanCode)
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw error;
  if (!voucher) throw new Error('优惠码不存在或已停用');

  const now = new Date();
  if (voucher.starts_at && new Date(voucher.starts_at) > now) {
    throw new Error('该优惠券尚未到生效时间');
  }
  if (voucher.expires_at && new Date(voucher.expires_at) < now) {
    throw new Error('该优惠券已过期');
  }
  if (voucher.usage_limit != null && voucher.used_count >= voucher.usage_limit) {
    throw new Error('该优惠券已被抢光');
  }
  if (Number(subtotalMYR) < Number(voucher.min_spend_myr || 0)) {
    throw new Error(`需满 RM ${Number(voucher.min_spend_myr).toFixed(2)} 才可使用此优惠券`);
  }

  return {
    voucher,
    discountMYR: previewVoucherDiscount(voucher, subtotalMYR),
  };
}

export async function fetchAllVouchersAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('vouchers')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchScopedVouchers({ role, merchantId, agentTeamId }) {
  const client = assertSupabaseConfigured();
  let query = client.from('vouchers').select('*').order('created_at', { ascending: false });
  if (role === 'merchant' && merchantId) {
    query = query.eq('merchant_id', merchantId).eq('scope_type', 'merchant');
  } else if (role === 'agent_admin' && agentTeamId) {
    query = query.eq('agent_team_id', agentTeamId).eq('scope_type', 'agent_team');
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function saveVoucherAdmin(payload) {
  const client = assertSupabaseConfigured();
  const scopeType = payload.scope_type || 'platform';
  const normalizeDate = (val) => {
    if (!val) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  const record = {
    code: payload.code.trim().toUpperCase(),
    title: payload.title.trim(),
    description: payload.description?.trim() || '',
    discount_type: payload.discount_type || 'fixed',
    discount_value: Number(payload.discount_value || 0),
    min_spend_myr: Number(payload.min_spend_myr || 0),
    max_discount_myr: payload.max_discount_myr !== '' && payload.max_discount_myr != null
      ? Number(payload.max_discount_myr)
      : null,
    usage_limit: payload.usage_limit !== '' && payload.usage_limit != null
      ? Number(payload.usage_limit)
      : null,
    starts_at: normalizeDate(payload.starts_at),
    expires_at: normalizeDate(payload.expires_at),
    scope_type: scopeType,
    merchant_id: scopeType === 'merchant' ? payload.merchant_id || null : null,
    agent_team_id: scopeType === 'agent_team' ? payload.agent_team_id || null : null,
    voucher_category: payload.voucher_category || 'discount',
    is_active: Boolean(payload.is_active ?? true),
  };

  if (payload.id) {
    const { data, error } = await client
      .from('vouchers')
      .update(record)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await client.from('vouchers').insert(record).select().single();
  if (error) throw error;
  return data;
}

export async function deleteVoucherAdmin(id) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('vouchers').delete().eq('id', id);
  if (error) throw error;
}

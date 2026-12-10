import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export const TIER_META = {
  bronze: { label: '青铜会员', color: 'bg-amber-50 text-amber-800 border-amber-200', nextAt: 300 },
  silver: { label: '白银会员', color: 'bg-slate-100 text-slate-700 border-slate-300', nextAt: 1500 },
  gold: { label: '黄金会员', color: 'bg-yellow-50 text-yellow-800 border-yellow-300', nextAt: 5000 },
  platinum: { label: '白金会员', color: 'bg-indigo-50 text-indigo-800 border-indigo-200', nextAt: null },
};

export async function fetchActiveFlashSales() {
  if (!isSupabaseConfigured || !supabase) return [];
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('promotions')
    .select(
      `
      *,
      promotion_items (
        id,
        product_id,
        promo_price_myr,
        stock_limit,
        products (
          id, name, slug, price_myr, compare_at_price_myr, stock_qty, status, actual_sold_count, rating_avg,
          merchants ( id, store_name, slug ),
          product_images ( image_url, is_primary, sort_order ),
          product_sales_counters ( * )
        )
      )
    `
    )
    .eq('is_active', true)
    .lte('starts_at', nowIso)
    .gte('ends_at', nowIso)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchActivePromoPricesMap(productIds = []) {
  if (!isSupabaseConfigured || !supabase || !productIds?.length) return {};
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('promotion_items')
    .select('product_id, promo_price_myr, stock_limit, promotions!inner ( id, title, promo_type, is_active, starts_at, ends_at )')
    .in('product_id', productIds)
    .eq('promotions.is_active', true)
    .lte('promotions.starts_at', nowIso)
    .gte('promotions.ends_at', nowIso);
  if (error) return {};
  const map = {};
  (data || []).forEach((row) => {
    const p = Number(row.promo_price_myr);
    if (!Number.isFinite(p) || p < 0) return;
    if (!map[row.product_id] || p < map[row.product_id].promo_price_myr) {
      map[row.product_id] = {
        promo_price_myr: p,
        title: row.promotions?.title || '',
        ends_at: row.promotions?.ends_at || null,
        promo_type: row.promotions?.promo_type || 'flash_sale',
      };
    }
  });
  return map;
}

export async function fetchPromotionsScoped({ role, merchantId, agentTeamId }) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('promotions')
    .select(
      `
      *,
      promotion_items (
        id, product_id, promo_price_myr, stock_limit,
        products ( id, name, price_myr, slug )
      )
    `
    )
    .order('created_at', { ascending: false });

  if (role === 'merchant') {
    if (!merchantId) return [];
    query = query.eq('merchant_id', merchantId).eq('scope_type', 'merchant');
  } else if (role === 'agent_admin') {
    if (!agentTeamId) return [];
    query = query.eq('agent_team_id', agentTeamId).eq('scope_type', 'agent_team');
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function savePromotionScoped({
  promotion,
  items = [],
  role,
  userId,
  merchantId = null,
  agentTeamId = null,
}) {
  const client = assertSupabaseConfigured();
  const scopeType =
    role === 'merchant'
      ? 'merchant'
      : role === 'agent_admin'
        ? 'agent_team'
        : promotion.scope_type || 'platform';

  const row = {
    title: promotion.title.trim(),
    description: promotion.description?.trim() || '',
    promo_type: promotion.promo_type || 'flash_sale',
    scope_type: scopeType,
    merchant_id: scopeType === 'merchant' ? merchantId : null,
    agent_team_id: scopeType === 'agent_team' ? agentTeamId : null,
    starts_at: promotion.starts_at || new Date().toISOString(),
    ends_at:
      promotion.ends_at ||
      new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    is_active: promotion.is_active !== false,
    created_by: userId,
  };

  let promoId = promotion.id;
  if (promoId) {
    const { error } = await client.from('promotions').update(row).eq('id', promoId);
    if (error) throw error;
    await client.from('promotion_items').delete().eq('promotion_id', promoId);
  } else {
    const { data, error } = await client.from('promotions').insert(row).select('id').single();
    if (error) throw error;
    promoId = data.id;
  }

  const cleanItems = items
    .filter((it) => it.product_id && it.promo_price_myr !== '')
    .map((it) => ({
      promotion_id: promoId,
      product_id: it.product_id,
      promo_price_myr: Number(it.promo_price_myr),
      stock_limit: it.stock_limit ? Number(it.stock_limit) : null,
    }));

  if (cleanItems.length > 0) {
    const { error: itemErr } = await client.from('promotion_items').insert(cleanItems);
    if (itemErr) throw itemErr;
  }
  return promoId;
}

export async function togglePromotionActive(id, isActive) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('promotions')
    .update({ is_active: Boolean(isActive) })
    .eq('id', id);
  if (error) throw error;
}

export async function deletePromotion(id) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('promotions').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchMyLoyaltyAccount(userId) {
  const client = assertSupabaseConfigured();
  const { data } = await client
    .from('loyalty_accounts')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  return data || { user_id: userId, points_balance: 0, lifetime_points: 0, tier: 'bronze' };
}

export async function fetchMyLoyaltyTransactions(userId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('loyalty_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return data || [];
}

export async function redeemLoyaltyPointsViaRpc(points) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('redeem_loyalty_points', {
    p_points: Number(points),
  });
  if (error) throw error;
  return data;
}

export async function recordLoginLog() {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    await supabase.rpc('record_login_log', { p_user_agent: ua });
  } catch {
    // ignore non-critical audit log failure
  }
}

export async function fetchMyLoginLogs(userId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('login_logs')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(15);
  if (error) throw error;
  return data || [];
}

export async function deactivateOwnAccountViaRpc(reason = '用户主动申请停用') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('deactivate_own_account', {
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

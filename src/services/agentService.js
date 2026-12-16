import { assertSupabaseConfigured } from '../lib/supabase.js';

export async function invokeEdgeFunction(functionName, payload) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.functions.invoke(functionName, {
    body: payload,
  });
  if (error) {
    let detailedMessage = '';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const body = await error.context.json();
        detailedMessage = body?.error || '';
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detailedMessage || error.message || `调用服务端函数 ${functionName} 失败`);
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}

export async function fetchAgentTeamOverview(teamId) {
  const client = assertSupabaseConfigured();
  const [{ data: merchants, error: mErr }, { data: orders, error: oErr }] = await Promise.all([
    client
      .from('merchants')
      .select('id, store_name, status, state, city, created_at, owner_id')
      .eq('agent_team_id', teamId)
      .order('created_at', { ascending: false }),
    client
      .from('orders')
      .select('id, order_number, total_myr, order_status, merchant_id, created_at')
      .eq('agent_team_id', teamId)
      .order('created_at', { ascending: false }),
  ]);

  if (mErr) throw mErr;
  if (oErr) throw oErr;

  const merchantList = merchants || [];
  const orderList = orders || [];
  const validOrders = orderList.filter(
    (o) => !['cancelled', 'refunded', 'pending'].includes(o.order_status)
  );
  const totalSalesMYR = validOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0);

  return {
    merchantCount: merchantList.length,
    activeMerchantCount: merchantList.filter((m) => m.status === 'active').length,
    totalOrders: orderList.length,
    totalSalesMYR,
    merchants: merchantList,
    orders: orderList,
  };
}

export async function fetchTeamMerchants(teamId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('merchants')
    .select(
      `
      *,
      profiles:owner_id ( id, full_name, email, phone, account_status )
    `
    )
    .eq('agent_team_id', teamId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchTeamMerchantDetail(teamId, merchantId) {
  const client = assertSupabaseConfigured();
  const [{ data: merchant, error: mErr }, { data: products, error: pErr }, { data: orders, error: oErr }] =
    await Promise.all([
      client
        .from('merchants')
        .select('*, profiles:owner_id ( id, full_name, email, phone, account_status )')
        .eq('id', merchantId)
        .eq('agent_team_id', teamId)
        .maybeSingle(),
      client
        .from('products')
        .select('id, name, price_myr, stock_qty, sold_count, status')
        .eq('merchant_id', merchantId)
        .order('created_at', { ascending: false }),
      client
        .from('orders')
        .select('id, order_number, total_myr, order_status, created_at')
        .eq('merchant_id', merchantId)
        .eq('agent_team_id', teamId)
        .order('created_at', { ascending: false }),
    ]);

  if (mErr) throw mErr;
  if (pErr) throw pErr;
  if (oErr) throw oErr;

  return {
    merchant,
    products: products || [],
    orders: orders || [],
  };
}

export async function fetchTeamProducts(teamId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('products')
    .select(
      `
      *,
      merchants!inner ( id, store_name, agent_team_id ),
      categories ( id, name ),
      product_sales_counters ( * )
    `
    )
    .eq('merchants.agent_team_id', teamId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchTeamOrders(teamId) {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: financials }] = await Promise.all([
    client
      .from('orders')
      .select(
        `
      *,
      merchants ( id, store_name, slug ),
      order_items ( id, product_id, product_name_snapshot, variant_label, unit_price_myr, quantity, line_total_myr )
    `
      )
      .eq('agent_team_id', teamId)
      .order('created_at', { ascending: false }),
    client.from('order_financials').select('*').eq('agent_team_id', teamId),
  ]);
  if (error) throw error;

  const orders = data || [];
  const finMap = Object.fromEntries((financials || []).map((f) => [f.order_id, f]));
  const buyerIds = [...new Set(orders.map((o) => o.buyer_id).filter(Boolean))];
  let buyerMap = {};
  if (buyerIds.length > 0) {
    const { data: buyers } = await client
      .from('profiles')
      .select('id, full_name, email, phone')
      .in('id', buyerIds);
    buyerMap = Object.fromEntries((buyers || []).map((b) => [b.id, b]));
  }

  return orders.map((o) => ({
    ...o,
    buyerProfile: buyerMap[o.buyer_id] || null,
    financial: finMap[o.id] || null,
  }));
}

export async function createMerchantAccount(payload) {
  return invokeEdgeFunction('create-merchant', payload);
}

export async function toggleScopedAccountStatus(targetUserId, nextStatus) {
  return invokeEdgeFunction('manage-account-status', {
    target_user_id: targetUserId,
    next_status: nextStatus,
  });
}

export async function removeMerchantFromTeam(merchantId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('scoped_delete_merchant', {
    p_merchant_id: merchantId,
    p_force_delete_orders: false,
    p_mode: 'unlink_team',
  });
  if (error) throw error;
  return data;
}

export async function deleteTeamMerchant(merchantId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('scoped_delete_merchant', {
    p_merchant_id: merchantId,
    p_force_delete_orders: false,
    p_mode: 'delete',
  });
  if (error) throw error;
  return data;
}

export async function fetchTeamMerchantTopups(teamId) {
  if (!teamId) return [];
  const client = assertSupabaseConfigured();
  const { data: merchants, error: mErr } = await client
    .from('merchants')
    .select('id, owner_id, store_name, profiles:owner_id ( id, full_name, email, phone, role )')
    .eq('agent_team_id', teamId);
  if (mErr) throw mErr;

  const merchantList = merchants || [];
  const ownerIds = [...new Set(merchantList.map((m) => m.owner_id).filter(Boolean))];
  if (ownerIds.length === 0) return [];

  const merchantByOwner = Object.fromEntries(merchantList.map((m) => [m.owner_id, m]));
  const { data: rows, error } = await client
    .from('wallet_topups')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });
  if (error) throw error;

  return (rows || []).map((r) => {
    const m = merchantByOwner[r.user_id] || null;
    return {
      ...r,
      merchant: m ? { id: m.id, store_name: m.store_name } : null,
      userProfile: m?.profiles || null,
    };
  });
}

export async function fetchTeamMerchantWithdrawals(teamId) {
  if (!teamId) return [];
  const client = assertSupabaseConfigured();
  const { data: merchants, error: mErr } = await client
    .from('merchants')
    .select('id, owner_id, store_name, profiles:owner_id ( id, full_name, email, phone, role )')
    .eq('agent_team_id', teamId);
  if (mErr) throw mErr;

  const merchantList = merchants || [];
  const ownerIds = [...new Set(merchantList.map((m) => m.owner_id).filter(Boolean))];
  if (ownerIds.length === 0) return [];

  const merchantByOwner = Object.fromEntries(merchantList.map((m) => [m.owner_id, m]));
  const { data: rows, error } = await client
    .from('wallet_withdrawals')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });
  if (error) throw error;

  return (rows || []).map((r) => {
    const m = merchantByOwner[r.user_id] || null;
    return {
      ...r,
      merchant: m ? { id: m.id, store_name: m.store_name } : null,
      userProfile: m?.profiles || null,
    };
  });
}

export async function reviewTeamTopup(topupId, decision, adminNote = '') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_review_wallet_topup', {
    p_topup_id: topupId,
    p_decision: decision,
    p_admin_note: adminNote,
  });
  if (error) throw error;
  return data;
}

export async function reviewTeamWithdrawal(withdrawalId, decision, adminNote = '') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_review_wallet_withdrawal', {
    p_withdrawal_id: withdrawalId,
    p_decision: decision,
    p_admin_note: adminNote,
  });
  if (error) throw error;
  return data;
}

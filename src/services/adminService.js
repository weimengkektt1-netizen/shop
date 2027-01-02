import { assertSupabaseConfigured, createEphemeralAuthClient } from '../lib/supabase.js';
import { sortCategoriesHierarchically } from '../lib/categoryUtils.js';
import { invokeEdgeFunction } from './agentService.js';
import { slugify } from '../lib/formatters.js';

function toMalaysiaDateKey(isoString) {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(
      new Date(isoString)
    );
  } catch {
    return '';
  }
}

export async function fetchAdminOverview() {
  const client = assertSupabaseConfigured();
  const [
    { data: profiles },
    { data: teams },
    { data: merchants },
    { data: products },
    { data: orders },
    { data: supportConvs },
    { data: reviews },
    { data: wallets },
    { data: topups },
    { data: withdrawals },
    { data: afterSalesList },
    { data: paymentTxs },
  ] = await Promise.all([
    client.from('profiles').select('id, role, account_status'),
    client.from('agent_teams').select('id, name, code, region, status'),
    client.from('merchants').select('id, store_name, status, agent_team_id'),
    client
      .from('products')
      .select(
        'id, name, sku, price_myr, status, stock_qty, low_stock_threshold, sold_count, actual_sold_count, merchant_id, merchants ( store_name )'
      ),
    client
      .from('orders')
      .select(
        'id, order_number, total_myr, order_status, payment_status, admin_audit_status, agent_team_id, merchant_id, created_at, merchants ( store_name )'
      )
      .order('created_at', { ascending: false }),
    client.from('support_conversations').select('id, status'),
    client.from('product_reviews').select('id, is_visible'),
    client.from('wallets').select('*'),
    client.from('wallet_topups').select('id, status, amount_myr'),
    client.from('wallet_withdrawals').select('id, status, amount_myr'),
    client.from('after_sales_requests').select('id, status'),
    client.from('payment_transactions').select('id, status, amount_myr'),
  ]);

  const orderList = orders || [];
  const validOrders = orderList.filter(
    (o) => !['cancelled', 'refunded', 'pending'].includes(o.order_status)
  );
  const gmvMYR = validOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0);

  const todayKey = toMalaysiaDateKey(new Date().toISOString());
  const todayValidOrders = validOrders.filter((o) => toMalaysiaDateKey(o.created_at) === todayKey);
  const todayOrderCount = orderList.filter((o) => toMalaysiaDateKey(o.created_at) === todayKey).length;
  const todayGmvMYR = todayValidOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0);

  const teamStats = (teams || []).map((t) => {
    const teamMerchants = (merchants || []).filter((m) => m.agent_team_id === t.id);
    const teamOrders = validOrders.filter((o) => o.agent_team_id === t.id);
    return {
      ...t,
      merchantCount: teamMerchants.length,
      orderCount: teamOrders.length,
      gmvMYR: teamOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0),
    };
  });

  const merchantRankings = (merchants || [])
    .map((m) => {
      const mOrders = validOrders.filter((o) => o.merchant_id === m.id);
      return {
        id: m.id,
        store_name: m.store_name,
        status: m.status,
        orderCount: mOrders.length,
        gmvMYR: mOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0),
      };
    })
    .sort((a, b) => b.gmvMYR - a.gmvMYR)
    .slice(0, 10);

  const topProducts = [...(products || [])]
    .sort(
      (a, b) =>
        Number(b.actual_sold_count ?? b.sold_count ?? 0) -
        Number(a.actual_sold_count ?? a.sold_count ?? 0)
    )
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      price_myr: p.price_myr,
      actual_sold_count: Number(p.actual_sold_count ?? p.sold_count ?? 0),
      stock_qty: p.stock_qty,
      status: p.status,
      store_name: p.merchants?.store_name || '',
    }));

  const walletList = wallets || [];
  const totalWalletBalanceMYR = walletList.reduce(
    (s, w) => s + Number(w.balance_myr || 0) + Number(w.earnings_balance_myr || 0),
    0
  );
  const rmaList = afterSalesList || [];

  return {
    buyerCount: (profiles || []).filter((p) => p.role === 'buyer').length,
    agentCount: (teams || []).length,
    merchantCount: (merchants || []).length,
    pendingMerchantsCount: (merchants || []).filter((m) => m.status === 'pending').length,
    productCount: (products || []).length,
    lowStockProductsCount: (products || []).filter(
      (p) => p.status === 'active' && Number(p.stock_qty) <= Number(p.low_stock_threshold ?? 10)
    ).length,
    suspendedProductsCount: (products || []).filter((p) => p.status === 'suspended').length,
    orderCount: orderList.length,
    todayOrderCount,
    todayGmvMYR,
    pendingAuditOrdersCount: orderList.filter(
      (o) =>
        (o.admin_audit_status || 'pending_review') === 'pending_review' &&
        o.order_status !== 'cancelled'
    ).length,
    flaggedOrdersCount: orderList.filter((o) => o.admin_audit_status === 'flagged').length,
    refundPendingOrdersCount: orderList.filter((o) => o.payment_status === 'refund_pending').length,
    disputedAfterSalesCount: rmaList.filter((a) => a.status === 'disputed_admin').length,
    openAfterSalesCount: rmaList.filter((a) =>
      ['disputed_admin', 'pending_merchant', 'approved_return'].includes(a.status)
    ).length,
    openSupportCount: (supportConvs || []).filter((c) => c.status === 'open').length,
    reviewCount: (reviews || []).length,
    pendingTopupsCount: (topups || []).filter((t) => t.status === 'pending').length,
    pendingWithdrawalsCount: (withdrawals || []).filter((w) => w.status === 'pending').length,
    pendingPaymentProofsCount: (paymentTxs || []).filter(
      (p) => p.status === 'awaiting_verification'
    ).length,
    totalWalletBalanceMYR,
    gmvMYR,
    recentOrders: orderList.slice(0, 8),
    allOrders: orderList,
    teamStats: teamStats.sort((a, b) => b.gmvMYR - a.gmvMYR),
    merchantRankings,
    topProducts,
  };
}

export async function fetchAllAgentTeams() {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: merchants }, { data: orders }, { data: wallets }] =
    await Promise.all([
      client
        .from('agent_teams')
        .select(
          `
          *,
          profiles:agent_admin_id ( id, full_name, email, phone, account_status )
        `
        )
        .order('created_at', { ascending: false }),
      client.from('merchants').select('id, agent_team_id, status'),
      client.from('orders').select('id, agent_team_id, total_myr, order_status'),
      client.from('wallets').select('*'),
    ]);
  if (error) throw error;

  const merchantList = merchants || [];
  const orderList = orders || [];
  const walletMap = Object.fromEntries((wallets || []).map((w) => [w.user_id, w]));

  return (data || []).map((t) => {
    const tMerchants = merchantList.filter((m) => m.agent_team_id === t.id);
    const tOrders = orderList.filter(
      (o) => o.agent_team_id === t.id && o.order_status !== 'cancelled'
    );
    return {
      ...t,
      wallet: walletMap[t.agent_admin_id] || { balance_myr: 0, frozen_myr: 0 },
      merchantCount: tMerchants.length,
      activeMerchantCount: tMerchants.filter((m) => m.status === 'active').length,
      orderCount: tOrders.length,
      gmvMYR: tOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0),
    };
  });
}

export async function updateAgentTeamAdmin(teamId, payload) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('agent_teams')
    .update({
      name: payload.name.trim(),
      code: payload.code.trim().toUpperCase(),
      region: payload.region.trim(),
      status: payload.status,
    })
    .eq('id', teamId);
  if (error) throw error;

  if (payload.agent_admin_id && (payload.full_name !== undefined || payload.phone !== undefined)) {
    const profilePatch = {};
    if (payload.full_name !== undefined) profilePatch.full_name = payload.full_name.trim();
    if (payload.phone !== undefined) profilePatch.phone = payload.phone.trim();
    const { error: profErr } = await client
      .from('profiles')
      .update(profilePatch)
      .eq('id', payload.agent_admin_id);
    if (profErr) throw profErr;
  }
}

export async function createAgentAdminAccount(payload) {
  return invokeEdgeFunction('create-agent-admin', payload);
}

export async function fetchAllMerchants() {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: products }, { data: orders }, { data: wallets }] =
    await Promise.all([
      client
        .from('merchants')
        .select(
          `
          *,
          profiles:owner_id ( id, full_name, email, phone, account_status ),
          agent_teams ( id, name, code )
        `
        )
        .order('created_at', { ascending: false }),
      client.from('products').select('id, merchant_id, status'),
      client.from('orders').select('id, merchant_id, total_myr, order_status'),
      client.from('wallets').select('*'),
    ]);
  if (error) throw error;

  const prodList = products || [];
  const ordList = orders || [];
  const walletMap = Object.fromEntries((wallets || []).map((w) => [w.user_id, w]));

  return (data || []).map((m) => {
    const mProducts = prodList.filter((p) => p.merchant_id === m.id);
    const mOrders = ordList.filter(
      (o) => o.merchant_id === m.id && o.order_status !== 'cancelled'
    );
    return {
      ...m,
      wallet: walletMap[m.owner_id] || { balance_myr: 0, frozen_myr: 0 },
      productCount: mProducts.length,
      activeProductCount: mProducts.filter((p) => p.status === 'active').length,
      orderCount: mOrders.length,
      gmvMYR: mOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0),
    };
  });
}

export async function updateMerchantAdmin(merchantId, payload) {
  const client = assertSupabaseConfigured();
  const updateBody = {
    store_name: payload.store_name.trim(),
    ssm_registration_no: payload.ssm_registration_no?.trim() || null,
    state: payload.state,
    city: payload.city.trim(),
    description: payload.description?.trim() || '',
    status: payload.status,
    agent_team_id: payload.agent_team_id || null,
  };
  if (payload.seller_badge !== undefined) {
    updateBody.seller_badge = payload.seller_badge === 'verified' ? 'verified' : 'standard';
  }
  const { error } = await client.from('merchants').update(updateBody).eq('id', merchantId);
  if (error) throw error;

  if (payload.owner_id && payload.status && ['active', 'suspended'].includes(payload.status)) {
    const { error: profErr } = await client
      .from('profiles')
      .update({ account_status: payload.status })
      .eq('id', payload.owner_id);
    if (profErr) throw profErr;
  }
}

export async function updateMerchantSellerBadgeAdmin(merchantId, sellerBadge) {
  const client = assertSupabaseConfigured();
  const normalized = sellerBadge === 'verified' ? 'verified' : 'standard';
  const { error } = await client
    .from('merchants')
    .update({ seller_badge: normalized })
    .eq('id', merchantId);
  if (error) throw error;
  return normalized;
}

export async function updateProfileBasicAdmin(profileId, { full_name, phone, avatar_url }) {
  const client = assertSupabaseConfigured();
  const patch = {
    full_name: full_name.trim(),
    phone: phone.trim(),
  };
  if (avatar_url !== undefined) {
    patch.avatar_url = avatar_url?.trim() || null;
  }
  const { error } = await client.from('profiles').update(patch).eq('id', profileId);
  if (error) throw error;
}

export async function fetchAllBuyers() {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: orders }, { data: wallets }] = await Promise.all([
    client
      .from('profiles')
      .select('*')
      .eq('role', 'buyer')
      .order('created_at', { ascending: false }),
    client.from('orders').select('id, buyer_id, total_myr, order_status, created_at'),
    client.from('wallets').select('*'),
  ]);
  if (error) throw error;

  const orderList = orders || [];
  const walletMap = Object.fromEntries((wallets || []).map((w) => [w.user_id, w]));

  return (data || []).map((b) => {
    const bOrders = orderList.filter((o) => o.buyer_id === b.id);
    const validOrders = bOrders.filter((o) => o.order_status !== 'cancelled');
    return {
      ...b,
      wallet: walletMap[b.id] || {
        balance_myr: 0,
        frozen_myr: 0,
        total_recharged_myr: 0,
      },
      orderCount: bOrders.length,
      totalSpentMYR: validOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0),
    };
  });
}

export async function fetchBuyerOrdersAdmin(buyerId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('orders')
    .select(
      `
      id, order_number, total_myr, order_status, payment_status, admin_audit_status, created_at,
      merchants ( store_name )
    `
    )
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchBuyerAddressesAdmin(buyerId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('shipping_addresses')
    .select('*')
    .eq('buyer_id', buyerId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveBuyerAddressAdmin(buyerId, address) {
  const client = assertSupabaseConfigured();
  const payload = {
    buyer_id: buyerId,
    recipient_name: address.recipient_name.trim(),
    phone: address.phone.trim(),
    address_line_1: address.address_line_1.trim(),
    address_line_2: address.address_line_2?.trim() || '',
    postcode: address.postcode.trim(),
    city: address.city.trim(),
    state: address.state?.trim() || '',
    is_default: Boolean(address.is_default),
  };

  if (payload.is_default) {
    await client
      .from('shipping_addresses')
      .update({ is_default: false })
      .eq('buyer_id', buyerId);
  }

  if (address.id) {
    const { data, error } = await client
      .from('shipping_addresses')
      .update(payload)
      .eq('id', address.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await client
    .from('shipping_addresses')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteBuyerAddressAdmin(addressId) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('shipping_addresses').delete().eq('id', addressId);
  if (error) throw error;
}

export async function fetchAllProductsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('products')
    .select(
      `
      *,
      merchants ( id, store_name, slug ),
      categories ( id, name ),
      product_sales_counters ( * )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateProductStatusAdmin(productId, status) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('products').update({ status }).eq('id', productId);
  if (error) throw error;
}

export async function updateProductAdmin(productId, payload) {
  const client = assertSupabaseConfigured();
  const updateData = {
    name: payload.name.trim(),
    sku: payload.sku?.trim() || null,
    category_id: payload.category_id || null,
    price_myr: Number(payload.price_myr || 0),
    compare_at_price_myr:
      payload.compare_at_price_myr !== '' && payload.compare_at_price_myr != null
        ? Number(payload.compare_at_price_myr)
        : null,
    stock_qty: Math.max(0, Math.floor(Number(payload.stock_qty || 0))),
    low_stock_threshold: Math.max(0, Math.floor(Number(payload.low_stock_threshold ?? 10))),
    weight_grams: Math.max(0, Math.floor(Number(payload.weight_grams ?? 500))),
    description: payload.description?.trim() || '',
    status: payload.status || 'active',
  };
  const { data, error } = await client
    .from('products')
    .update(updateData)
    .eq('id', productId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteProductAdmin(productId) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('products').delete().eq('id', productId);
  if (error) {
    if (error.code === '23503') {
      throw new Error('该商品已有历史订单关联，无法直接物理删除，请改为「平台强制下架」或「已下架」。');
    }
    throw error;
  }
}

export async function fetchAllReviewsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_reviews')
    .select(
      `
      *,
      products ( id, name, slug ),
      merchants ( id, store_name ),
      profiles:buyer_id ( id, full_name, email )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function toggleReviewVisibilityAdmin(reviewId, isVisible) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('product_reviews')
    .update({
      is_visible: Boolean(isVisible),
      moderation_status: isVisible ? 'approved' : 'hidden',
    })
    .eq('id', reviewId);
  if (error) throw error;
}

export async function replyReviewAdmin(reviewId, replyText) {
  const client = assertSupabaseConfigured();
  const text = String(replyText || '').trim();
  if (!text) throw new Error('请输入回复内容');
  const { data, error } = await client
    .from('product_reviews')
    .update({
      merchant_reply: text,
      merchant_replied_at: new Date().toISOString(),
    })
    .eq('id', reviewId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchAllProductQuestionsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_questions')
    .select(
      `
      *,
      products ( id, name, slug ),
      merchants ( id, store_name ),
      profiles:asker_id ( id, full_name, email )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function toggleQuestionVisibilityAdmin(questionId, isVisible) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('product_questions')
    .update({ is_visible: Boolean(isVisible) })
    .eq('id', questionId);
  if (error) throw error;
}

export async function answerQuestionAdmin(questionId, answerText, adminUserId) {
  const client = assertSupabaseConfigured();
  const text = String(answerText || '').trim();
  if (!text) throw new Error('请输入回复内容');
  const { error } = await client
    .from('product_questions')
    .update({
      answer: text,
      answered_by: adminUserId,
      answered_at: new Date().toISOString(),
    })
    .eq('id', questionId);
  if (error) throw error;
}

export async function fetchBuyerLoyaltyAccountAdmin(buyerId) {
  const client = assertSupabaseConfigured();
  const { data } = await client
    .from('loyalty_accounts')
    .select('*')
    .eq('user_id', buyerId)
    .maybeSingle();
  return data || { user_id: buyerId, points_balance: 0, lifetime_points: 0, tier: 'bronze' };
}

export async function fetchAllCategoriesAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('categories')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return sortCategoriesHierarchically(data || []);
}

export async function saveCategoryAdmin(payload) {
  const client = assertSupabaseConfigured();
  const parentId = payload.parent_id || null;
  if (payload.id && parentId === payload.id) {
    throw new Error('不可将分类的所属上级设为自身');
  }
  const level = parentId ? 2 : 1;
  const resolvedSlug =
    payload.slug?.trim() || slugify(payload.name) || `cat-${Date.now().toString(36)}`;
  if (payload.id) {
    const { data, error } = await client
      .from('categories')
      .update({
        parent_id: parentId,
        level,
        name: payload.name.trim(),
        slug: resolvedSlug,
        image_url: payload.image_url?.trim() || null,
        sort_order: Number(payload.sort_order || 0),
        is_active: Boolean(payload.is_active),
      })
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await client
    .from('categories')
    .insert({
      parent_id: parentId,
      level,
      name: payload.name.trim(),
      slug: resolvedSlug,
      image_url: payload.image_url?.trim() || null,
      sort_order: Number(payload.sort_order || 0),
      is_active: Boolean(payload.is_active ?? true),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCategoryAdmin(categoryId) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('categories').delete().eq('id', categoryId);
  if (error) throw error;
}

export async function fetchAllOrdersAdmin() {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: financials }] = await Promise.all([
    client
      .from('orders')
      .select(
        `
      *,
      merchants ( id, store_name, slug ),
      agent_teams ( id, name, code ),
      order_items ( id, product_id, product_name_snapshot, variant_label, unit_price_myr, quantity, line_total_myr )
    `
      )
      .order('created_at', { ascending: false }),
    client.from('order_financials').select('*'),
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

export async function processOrderAdmin(
  orderId,
  { action, auditNote = '', nextOrderStatus = null, courierName = null, trackingNumber = null }
) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_process_order', {
    p_order_id: orderId,
    p_action: action,
    p_audit_note: auditNote,
    p_next_order_status: nextOrderStatus,
    p_courier_name: courierName,
    p_tracking_number: trackingNumber,
  });
  if (error) throw error;
  return data;
}

const ALLOWED_BATCH_ORDER_STATUSES = new Set([
  'pending',
  'paid',
  'processing',
  'shipped',
  'delivered',
]);

export async function batchUpdateOrderStatusAdmin(
  orderIds,
  nextOrderStatus,
  { auditNote = '', onProgress = null } = {}
) {
  const uniqueIds = [...new Set((Array.isArray(orderIds) ? orderIds : []).filter(Boolean))];
  if (uniqueIds.length === 0) {
    throw new Error('请先勾选至少一笔需要修改状态的订单');
  }
  if (!ALLOWED_BATCH_ORDER_STATUSES.has(nextOrderStatus)) {
    throw new Error('批量修改仅支持以下 5 种订单状态：待付款、已付款、备货中、已发货、已送达');
  }

  let succeeded = 0;
  const failedOrders = [];

  for (let i = 0; i < uniqueIds.length; i += 1) {
    const orderId = uniqueIds[i];
    try {
      await processOrderAdmin(orderId, {
        action: 'update_status_logistics',
        nextOrderStatus,
        auditNote: auditNote || `管理员批量修改订单状态 (${nextOrderStatus})`,
      });
      succeeded += 1;
    } catch (err) {
      failedOrders.push({
        orderId,
        message: err?.message || '更新失败',
      });
    }
    if (typeof onProgress === 'function') {
      onProgress(i + 1, uniqueIds.length);
    }
  }

  return {
    total: uniqueIds.length,
    succeeded,
    failed: failedOrders.length,
    failedOrders,
  };
}

const ALLOWED_BATCH_AUDIT_ACTIONS = new Set([
  'approve',
  'complete_and_settle',
  'flag',
]);

export async function batchAuditOrdersAdmin(
  orderIds,
  auditAction,
  { auditNote = '', onProgress = null } = {}
) {
  const uniqueIds = [...new Set((Array.isArray(orderIds) ? orderIds : []).filter(Boolean))];
  if (uniqueIds.length === 0) {
    throw new Error('请先勾选至少一笔需要审核的订单');
  }
  if (!ALLOWED_BATCH_AUDIT_ACTIONS.has(auditAction)) {
    throw new Error('不支持的批量审核操作类型');
  }

  let succeeded = 0;
  const failedOrders = [];

  for (let i = 0; i < uniqueIds.length; i += 1) {
    const orderId = uniqueIds[i];
    try {
      if (auditAction === 'complete_and_settle') {
        await completeAndSettleOrderAdmin(orderId, {
          auditNote: auditNote || '管理员批量审核完成订单并下发款项至卖家收益钱包',
        });
      } else {
        await processOrderAdmin(orderId, {
          action: auditAction,
          auditNote:
            auditNote ||
            (auditAction === 'approve' ? '管理员批量平台审核通过' : '管理员批量标记异常挂起'),
        });
      }
      succeeded += 1;
    } catch (err) {
      failedOrders.push({
        orderId,
        message: err?.message || '审核失败',
      });
    }
    if (typeof onProgress === 'function') {
      onProgress(i + 1, uniqueIds.length);
    }
  }

  return {
    total: uniqueIds.length,
    succeeded,
    failed: failedOrders.length,
    failedOrders,
  };
}

export async function completeAndSettleOrderAdmin(
  orderId,
  { auditNote = '', courierName = null, trackingNumber = null } = {}
) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_process_order', {
    p_order_id: orderId,
    p_action: 'complete_and_settle',
    p_audit_note: auditNote,
    p_next_order_status: 'delivered',
    p_courier_name: courierName,
    p_tracking_number: trackingNumber,
  });
  if (!error) return data;

  const isLegacyRpc = /不支持的操作类型:\s*complete_and_settle/i.test(error.message || '');
  if (!isLegacyRpc) throw error;

  // 兼容尚未执行 023 SQL 的旧库：依次审核通过 -> 更新为已签收及物流 -> 执行分账结算
  await processOrderAdmin(orderId, {
    action: 'approve',
    auditNote: auditNote || '管理员审核完成订单并下发款项',
    nextOrderStatus: 'delivered',
  });
  if (courierName || trackingNumber) {
    await processOrderAdmin(orderId, {
      action: 'update_status_logistics',
      auditNote: auditNote || '管理员审核完成订单并下发款项',
      nextOrderStatus: 'delivered',
      courierName,
      trackingNumber,
    });
  }
  const { data: settleData, error: settleErr } = await client.rpc('settle_order_financials', {
    p_order_id: orderId,
  });
  if (settleErr) throw settleErr;
  return { success: true, action: 'complete_and_settle', settlement: settleData };
}

export async function updateOrderStatusAdmin(orderId, orderStatus) {
  return processOrderAdmin(orderId, {
    action: 'update_status_logistics',
    nextOrderStatus: orderStatus,
  });
}

// ============================================================================
// 钱包、充值提现审核与资金流水（Super Admin）
// ============================================================================

export async function fetchAllWalletsAdmin() {
  const client = assertSupabaseConfigured();
  const [{ data: profiles, error }, { data: wallets }, { data: merchants }] = await Promise.all([
    client
      .from('profiles')
      .select('id, full_name, email, phone, role, account_status, created_at')
      .order('created_at', { ascending: false }),
    client.from('wallets').select('*'),
    client.from('merchants').select('owner_id, store_name'),
  ]);
  if (error) throw error;

  const walletMap = Object.fromEntries((wallets || []).map((w) => [w.user_id, w]));
  const storeMap = Object.fromEntries((merchants || []).map((m) => [m.owner_id, m.store_name]));

  return (profiles || []).map((p) => ({
    ...p,
    store_name: storeMap[p.id] || '',
    wallet: walletMap[p.id] || {
      user_id: p.id,
      balance_myr: 0,
      frozen_myr: 0,
      earnings_balance_myr: 0,
      earnings_frozen_myr: 0,
      total_earnings_myr: 0,
      total_recharged_myr: 0,
      total_spent_myr: 0,
      total_withdrawn_myr: 0,
    },
  }));
}

export async function fetchAllTopupsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallet_topups')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const rows = data || [];
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  let profileMap = {};
  if (userIds.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, full_name, email, phone, role')
      .in('id', userIds);
    profileMap = Object.fromEntries((profs || []).map((p) => [p.id, p]));
  }
  return rows.map((r) => ({ ...r, userProfile: profileMap[r.user_id] || null }));
}

export async function reviewTopupAdmin(topupId, decision, adminNote = '') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_review_wallet_topup', {
    p_topup_id: topupId,
    p_decision: decision,
    p_admin_note: adminNote,
  });
  if (error) throw error;
  return data;
}

export async function fetchAllWithdrawalsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallet_withdrawals')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const rows = data || [];
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  let profileMap = {};
  if (userIds.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, full_name, email, phone, role')
      .in('id', userIds);
    profileMap = Object.fromEntries((profs || []).map((p) => [p.id, p]));
  }
  return rows.map((r) => ({ ...r, userProfile: profileMap[r.user_id] || null }));
}

export async function reviewWithdrawalAdmin(withdrawalId, decision, adminNote = '') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_review_wallet_withdrawal', {
    p_withdrawal_id: withdrawalId,
    p_decision: decision,
    p_admin_note: adminNote,
  });
  if (error) throw error;
  return data;
}

export async function fetchAllWalletTransactionsAdmin(limit = 120) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('wallet_transactions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = data || [];
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  let profileMap = {};
  if (userIds.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, full_name, email, role')
      .in('id', userIds);
    profileMap = Object.fromEntries((profs || []).map((p) => [p.id, p]));
  }
  return rows.map((r) => ({ ...r, userProfile: profileMap[r.user_id] || null }));
}

export async function adjustUserWalletAdmin({
  targetUserId,
  mode,
  amountMYR,
  note = '',
  walletBucket = null,
}) {
  const client = assertSupabaseConfigured();
  const resolvedBucket = walletBucket || (mode === 'settlement' ? 'earnings' : 'recharge');
  const { data, error } = await client.rpc('admin_adjust_wallet', {
    p_target_user_id: targetUserId,
    p_mode: mode,
    p_amount_myr: Number(amountMYR),
    p_note: note,
    p_wallet_bucket: resolvedBucket,
  });
  if (!error) return data;

  const isMissingOverload =
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /Could not find the function/i.test(error.message || '');
  if (!isMissingOverload) throw error;

  const { data: legacyData, error: legacyErr } = await client.rpc('admin_adjust_wallet', {
    p_target_user_id: targetUserId,
    p_mode: mode,
    p_amount_myr: Number(amountMYR),
    p_note: note,
  });
  if (legacyErr) throw legacyErr;
  return legacyData;
}

export async function fetchAdminAuditLogs(limit = 100) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = data || [];
  const adminIds = [...new Set(rows.map((r) => r.admin_id).filter(Boolean))];
  let adminMap = {};
  if (adminIds.length > 0) {
    const { data: admins } = await client
      .from('profiles')
      .select('id, full_name, email')
      .in('id', adminIds);
    adminMap = Object.fromEntries((admins || []).map((a) => [a.id, a]));
  }
  return rows.map((r) => ({ ...r, adminProfile: adminMap[r.admin_id] || null }));
}

export async function fetchAllLoginLogsAdmin(limit = 120) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('login_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = data || [];
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  let profileMap = {};
  if (userIds.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, full_name, email, role')
      .in('id', userIds);
    profileMap = Object.fromEntries((profs || []).map((p) => [p.id, p]));
  }
  return rows.map((r) => ({ ...r, profile: profileMap[r.user_id] || null }));
}

export async function fetchBuyerLoginLogsAdmin(buyerId, limit = 20) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('login_logs')
    .select('*')
    .eq('user_id', buyerId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function updatePlatformSettingsAdmin(payload, userId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('platform_settings')
    .update({
      platform_name: payload.platform_name.trim(),
      announcement_text:
        payload.announcement_text?.trim() || '全马本地直发 · 单店满 RM 69 免运费',
      free_shipping_threshold_myr: Number(payload.free_shipping_threshold_myr),
      west_my_shipping_fee_myr: Number(payload.west_my_shipping_fee_myr),
      east_my_shipping_fee_myr: Number(payload.east_my_shipping_fee_myr),
      platform_commission_pct: Number(payload.platform_commission_pct),
      support_email: payload.support_email.trim(),
      maintenance_mode: Boolean(payload.maintenance_mode),
      logo_url: payload.logo_url?.trim() || '',
      seo_title: payload.seo_title?.trim() || '',
      seo_description: payload.seo_description?.trim() || '',
      seo_keywords: payload.seo_keywords?.trim() || '',
      allow_buyer_registration: payload.allow_buyer_registration !== false,
      allow_merchant_registration: Boolean(payload.allow_merchant_registration),
      footer_copyright: payload.footer_copyright?.trim() || '',
      updated_by: userId,
    })
    .eq('id', 1)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAgentTeamAdmin(teamId, { forceDeleteOrders = false } = {}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_delete_agent_team', {
    p_team_id: teamId,
    p_force_delete_orders: Boolean(forceDeleteOrders),
  });
  if (error) throw error;
  return data;
}

export async function deleteMerchantAdmin(merchantId, { forceDeleteOrders = false } = {}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('scoped_delete_merchant', {
    p_merchant_id: merchantId,
    p_force_delete_orders: Boolean(forceDeleteOrders),
    p_mode: 'delete',
  });
  if (error) throw error;
  return data;
}

export async function fetchOrderAutomationSummaryAdmin(unpaidHours = 24, autoConfirmDays = 7) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('get_automation_candidates_summary', {
    p_unpaid_hours: Number(unpaidHours || 24),
    p_auto_confirm_days: Number(autoConfirmDays || 7),
  });
  if (error) throw error;
  return data;
}

export async function runOrderAutomationAdmin(unpaidHours = 24, autoConfirmDays = 7) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('run_marketplace_order_automation', {
    p_unpaid_hours: Number(unpaidHours || 24),
    p_auto_confirm_days: Number(autoConfirmDays || 7),
  });
  if (error) throw error;
  return data;
}

export async function createBuyersAdmin(buyers) {
  try {
    return await invokeEdgeFunction('create-buyers', { buyers });
  } catch (err) {
    const msg = String(err?.message || '');
    const edgeUnavailable =
      /Failed to send a request to the Edge Function|FunctionsFetchError|404|NOT_FOUND/i.test(msg);
    if (!edgeUnavailable) throw err;

    // Fallback when create-buyers Edge Function is not yet deployed:
    // use an isolated non-persisted Supabase Auth client so the admin session stays intact.
    const tempClient = createEphemeralAuthClient();
    const list = Array.isArray(buyers) ? buyers : [buyers];
    const created = [];
    const failed = [];

    for (const item of list) {
      const email = String(item?.email || '').trim().toLowerCase();
      const password = String(item?.password || 'Aa112233') || 'Aa112233';
      const fullName = String(item?.full_name || '').trim();
      const phone = String(item?.phone || '').trim();

      if (!email || !fullName || password.length < 8) {
        failed.push({
          email: email || '(空邮箱)',
          full_name: fullName || '(空姓名)',
          error: '邮箱、姓名不能为空，且密码至少 8 位',
        });
        continue;
      }

      const { data, error } = await tempClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone,
          },
        },
      });

      if (error || !data?.user) {
        failed.push({
          email,
          full_name: fullName,
          error: error?.message || '创建买家账号失败',
        });
        continue;
      }

      created.push({
        id: data.user.id,
        email,
        full_name: fullName,
        phone,
        password,
      });
    }

    if (created.length === 0 && failed.length > 0) {
      throw new Error(failed[0].error);
    }

    return {
      success: true,
      fallback: true,
      created,
      failed,
    };
  }
}

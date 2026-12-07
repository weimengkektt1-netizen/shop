import { assertSupabaseConfigured } from '../lib/supabase.js';
import { invokeEdgeFunction } from './agentService.js';
import { slugify } from '../lib/formatters.js';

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
  ] = await Promise.all([
    client.from('profiles').select('id, role, account_status'),
    client.from('agent_teams').select('id, name, code, region, status'),
    client.from('merchants').select('id, store_name, status, agent_team_id'),
    client.from('products').select('id, status, stock_qty, low_stock_threshold'),
    client
      .from('orders')
      .select(
        'id, order_number, total_myr, order_status, payment_status, admin_audit_status, agent_team_id, merchant_id, created_at, merchants ( store_name )'
      )
      .order('created_at', { ascending: false }),
    client.from('support_conversations').select('id, status'),
    client.from('product_reviews').select('id, is_visible'),
  ]);

  const orderList = orders || [];
  const validOrders = orderList.filter((o) => o.order_status !== 'cancelled');
  const gmvMYR = validOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0);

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
    pendingAuditOrdersCount: orderList.filter(
      (o) => (o.admin_audit_status || 'pending_review') === 'pending_review' && o.order_status !== 'cancelled'
    ).length,
    flaggedOrdersCount: orderList.filter((o) => o.admin_audit_status === 'flagged').length,
    refundPendingOrdersCount: orderList.filter((o) => o.payment_status === 'refund_pending').length,
    openSupportCount: (supportConvs || []).filter((c) => c.status === 'open').length,
    reviewCount: (reviews || []).length,
    gmvMYR,
    recentOrders: orderList.slice(0, 8),
    allOrders: orderList,
    teamStats: teamStats.sort((a, b) => b.gmvMYR - a.gmvMYR),
  };
}

export async function fetchAllAgentTeams() {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: merchants }, { data: orders }] = await Promise.all([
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
  ]);
  if (error) throw error;

  const merchantList = merchants || [];
  const orderList = orders || [];

  return (data || []).map((t) => {
    const tMerchants = merchantList.filter((m) => m.agent_team_id === t.id);
    const tOrders = orderList.filter(
      (o) => o.agent_team_id === t.id && o.order_status !== 'cancelled'
    );
    return {
      ...t,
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
  const [{ data, error }, { data: products }, { data: orders }] = await Promise.all([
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
  ]);
  if (error) throw error;

  const prodList = products || [];
  const ordList = orders || [];

  return (data || []).map((m) => {
    const mProducts = prodList.filter((p) => p.merchant_id === m.id);
    const mOrders = ordList.filter((o) => o.merchant_id === m.id && o.order_status !== 'cancelled');
    return {
      ...m,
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

export async function updateProfileBasicAdmin(profileId, { full_name, phone }) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('profiles')
    .update({
      full_name: full_name.trim(),
      phone: phone.trim(),
    })
    .eq('id', profileId);
  if (error) throw error;
}

export async function fetchAllBuyers() {
  const client = assertSupabaseConfigured();
  const [{ data, error }, { data: orders }] = await Promise.all([
    client
      .from('profiles')
      .select('*')
      .eq('role', 'buyer')
      .order('created_at', { ascending: false }),
    client.from('orders').select('id, buyer_id, total_myr, order_status, created_at'),
  ]);
  if (error) throw error;

  const orderList = orders || [];
  return (data || []).map((b) => {
    const bOrders = orderList.filter((o) => o.buyer_id === b.id);
    const validOrders = bOrders.filter((o) => o.order_status !== 'cancelled');
    return {
      ...b,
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

export async function fetchAllProductsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('products')
    .select(
      `
      *,
      merchants ( id, store_name, slug ),
      categories ( id, name )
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
    .update({ is_visible: isVisible })
    .eq('id', reviewId);
  if (error) throw error;
}

export async function fetchAllCategoriesAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('categories')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveCategoryAdmin(payload) {
  const client = assertSupabaseConfigured();
  if (payload.id) {
    const { data, error } = await client
      .from('categories')
      .update({
        name: payload.name.trim(),
        slug: payload.slug?.trim() || slugify(payload.name),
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
      name: payload.name.trim(),
      slug: payload.slug?.trim() || slugify(payload.name),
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
  const { data, error } = await client
    .from('orders')
    .select(
      `
      *,
      merchants ( id, store_name, slug ),
      agent_teams ( id, name, code ),
      order_items ( id, product_id, product_name_snapshot, unit_price_myr, quantity, line_total_myr )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;

  const orders = data || [];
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

export async function updateOrderStatusAdmin(orderId, orderStatus) {
  return processOrderAdmin(orderId, {
    action: 'update_status_logistics',
    nextOrderStatus: orderStatus,
  });
}

export async function updatePlatformSettingsAdmin(payload, userId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('platform_settings')
    .update({
      platform_name: payload.platform_name.trim(),
      free_shipping_threshold_myr: Number(payload.free_shipping_threshold_myr),
      west_my_shipping_fee_myr: Number(payload.west_my_shipping_fee_myr),
      east_my_shipping_fee_myr: Number(payload.east_my_shipping_fee_myr),
      platform_commission_pct: Number(payload.platform_commission_pct),
      support_email: payload.support_email.trim(),
      maintenance_mode: Boolean(payload.maintenance_mode),
      updated_by: userId,
    })
    .eq('id', 1)
    .select()
    .single();
  if (error) throw error;
  return data;
}

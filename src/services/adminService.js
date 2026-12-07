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
  ] = await Promise.all([
    client.from('profiles').select('id, role, account_status'),
    client.from('agent_teams').select('id, name, code, region, status'),
    client.from('merchants').select('id, store_name, status'),
    client.from('products').select('id, status'),
    client.from('orders').select('id, order_number, total_myr, order_status, created_at').order('created_at', { ascending: false }),
  ]);

  const orderList = orders || [];
  const validOrders = orderList.filter((o) => o.order_status !== 'cancelled');
  const gmvMYR = validOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0);

  return {
    buyerCount: (profiles || []).filter((p) => p.role === 'buyer').length,
    agentCount: (teams || []).length,
    merchantCount: (merchants || []).length,
    productCount: (products || []).length,
    orderCount: orderList.length,
    gmvMYR,
    recentOrders: orderList.slice(0, 8),
    allOrders: orderList,
  };
}

export async function fetchAllAgentTeams() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('agent_teams')
    .select(
      `
      *,
      profiles:agent_admin_id ( id, full_name, email, phone, account_status )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createAgentAdminAccount(payload) {
  return invokeEdgeFunction('create-agent-admin', payload);
}

export async function fetchAllMerchants() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('merchants')
    .select(
      `
      *,
      profiles:owner_id ( id, full_name, email, phone, account_status ),
      agent_teams ( id, name, code )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchAllBuyers() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('role', 'buyer')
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
      merchants ( id, store_name ),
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
      merchants ( id, store_name ),
      agent_teams ( id, name, code )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateOrderStatusAdmin(orderId, orderStatus) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('orders')
    .update({ order_status: orderStatus })
    .eq('id', orderId);
  if (error) throw error;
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

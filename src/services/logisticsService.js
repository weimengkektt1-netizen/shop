import { assertSupabaseConfigured } from '../lib/supabase.js';

function sanitizeCarrierCode(rawCode, fallbackName = '') {
  const base = (rawCode || fallbackName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || `carrier_${Date.now().toString(36)}`;
}

function normalizeCarrierPayload(patch, { includeCode = false } = {}) {
  const name = (patch.name || '').trim();
  if (!name) {
    throw new Error('请输入物流承运商名称');
  }
  const westBase = Number(patch.west_base_myr ?? 8);
  const westPerKg = Number(patch.west_per_kg_myr ?? 2.5);
  const eastBase = Number(patch.east_base_myr ?? 15);
  const eastPerKg = Number(patch.east_per_kg_myr ?? 6);
  const freeThreshold =
    patch.free_threshold_myr === '' || patch.free_threshold_myr == null
      ? null
      : Number(patch.free_threshold_myr);

  if (
    Number.isNaN(westBase) ||
    westBase < 0 ||
    Number.isNaN(westPerKg) ||
    westPerKg < 0 ||
    Number.isNaN(eastBase) ||
    eastBase < 0 ||
    Number.isNaN(eastPerKg) ||
    eastPerKg < 0 ||
    (freeThreshold !== null && (Number.isNaN(freeThreshold) || freeThreshold < 0))
  ) {
    throw new Error('运费与免邮门槛必须为不小于 0 的有效数字');
  }

  const row = {
    name,
    is_enabled: patch.is_enabled !== false,
    west_base_myr: westBase,
    west_per_kg_myr: westPerKg,
    east_base_myr: eastBase,
    east_per_kg_myr: eastPerKg,
    free_threshold_myr: freeThreshold,
    estimated_days: (patch.estimated_days || '').trim() || '2-5 个工作日',
    tracking_url_template: (patch.tracking_url_template || '').trim(),
    sort_order: Number.isFinite(Number(patch.sort_order)) ? Number(patch.sort_order) : 10,
    updated_at: new Date().toISOString(),
  };

  if (includeCode) {
    row.code = sanitizeCarrierCode(patch.code, name);
  }
  return row;
}

export async function fetchEnabledShippingCarriers() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('shipping_carriers')
    .select('*')
    .eq('is_enabled', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function fetchAllShippingCarriersAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('shipping_carriers')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createShippingCarrierAdmin(payload) {
  const client = assertSupabaseConfigured();
  const row = normalizeCarrierPayload(payload, { includeCode: true });
  const { data, error } = await client
    .from('shipping_carriers')
    .insert(row)
    .select()
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error(`物流代码「${row.code}」已存在，请更换其他代码。`);
    }
    throw error;
  }
  return data;
}

export async function updateShippingCarrierAdmin(carrierId, patch) {
  const client = assertSupabaseConfigured();
  const row = normalizeCarrierPayload(patch, { includeCode: Boolean(patch.code) });
  const { data, error } = await client
    .from('shipping_carriers')
    .update(row)
    .eq('id', carrierId)
    .select()
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error(`物流代码「${row.code}」已被其他承运商占用，请更换。`);
    }
    throw error;
  }
  return data;
}

export async function deleteShippingCarrierAdmin(carrierId) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('shipping_carriers')
    .delete()
    .eq('id', carrierId);
  if (error) throw error;
  return { success: true };
}

export function buildCarrierTrackingUrl(carrierOrTemplate, trackingNumber) {
  const tpl =
    typeof carrierOrTemplate === 'string'
      ? carrierOrTemplate
      : carrierOrTemplate?.tracking_url_template || '';
  if (!tpl || !trackingNumber) return '';
  return tpl.replace('{tracking}', encodeURIComponent(String(trackingNumber).trim()));
}

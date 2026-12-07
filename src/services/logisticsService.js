import { assertSupabaseConfigured } from '../lib/supabase.js';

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

export async function updateShippingCarrierAdmin(carrierId, patch) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('shipping_carriers')
    .update({
      name: patch.name?.trim(),
      is_enabled: Boolean(patch.is_enabled),
      west_base_myr: Number(patch.west_base_myr ?? 8),
      west_per_kg_myr: Number(patch.west_per_kg_myr ?? 2.5),
      east_base_myr: Number(patch.east_base_myr ?? 15),
      east_per_kg_myr: Number(patch.east_per_kg_myr ?? 6),
      free_threshold_myr:
        patch.free_threshold_myr === '' || patch.free_threshold_myr == null
          ? null
          : Number(patch.free_threshold_myr),
      estimated_days: patch.estimated_days?.trim() || '2-5 个工作日',
      tracking_url_template: patch.tracking_url_template?.trim() || '',
      updated_at: new Date().toISOString(),
    })
    .eq('id', carrierId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export function buildCarrierTrackingUrl(carrierOrTemplate, trackingNumber) {
  const tpl =
    typeof carrierOrTemplate === 'string'
      ? carrierOrTemplate
      : carrierOrTemplate?.tracking_url_template || '';
  if (!tpl || !trackingNumber) return '';
  return tpl.replace('{tracking}', encodeURIComponent(String(trackingNumber).trim()));
}

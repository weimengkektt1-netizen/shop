import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export async function saveProductSalesCounter({
  productId,
  displaySoldCount,
  salesDisplayMode,
  enableSalesCounter,
  autoIncrement,
  incrementInterval,
  incrementAmount,
  note = '',
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('save_product_sales_counter', {
    p_product_id: productId,
    p_display_sold_count: Number(displaySoldCount || 0),
    p_sales_display_mode: salesDisplayMode,
    p_enable_sales_counter: Boolean(enableSalesCounter),
    p_auto_increment: Boolean(autoIncrement),
    p_increment_interval: Math.max(1, Number(incrementInterval || 60)),
    p_increment_amount: Math.max(1, Number(incrementAmount || 1)),
    p_note: note,
  });
  if (error) throw error;
  return data;
}

export async function fetchSalesCounterLogs(productId, limit = 30) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_sales_counter_logs')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = data || [];
  const actorIds = [...new Set(rows.map((r) => r.changed_by).filter(Boolean))];
  let actorMap = {};
  if (actorIds.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, full_name, email')
      .in('id', actorIds);
    actorMap = Object.fromEntries((profs || []).map((p) => [p.id, p]));
  }
  return rows.map((r) => ({ ...r, actorProfile: actorMap[r.changed_by] || null }));
}

export async function syncDueSalesCounters(productId = null) {
  if (!isSupabaseConfigured || !supabase) return 0;
  const { data, error } = await supabase.rpc('sync_due_sales_counters', {
    p_product_id: productId,
  });
  if (error) return 0;
  return Number(data || 0);
}

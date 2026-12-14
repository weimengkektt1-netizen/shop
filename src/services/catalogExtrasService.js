import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export async function fetchProductVariants(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return [];
  const { data, error } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', productId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function fetchAllProductVariantsMerchant(productId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_variants')
    .select('*')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveProductVariantsMerchant(merchantId, productId, variants = []) {
  const client = assertSupabaseConfigured();
  const { data: existingRows, error: fetchErr } = await client
    .from('product_variants')
    .select('id')
    .eq('product_id', productId)
    .eq('merchant_id', merchantId);
  if (fetchErr) throw fetchErr;
  const existingIds = new Set((existingRows || []).map((r) => r.id));

  const clean = variants
    .filter((v) => v.option_value?.trim())
    .map((v, idx) => ({
      id: v.id && existingIds.has(v.id) ? v.id : null,
      payload: {
        product_id: productId,
        merchant_id: merchantId,
        option_name: v.option_name?.trim() || '规格',
        option_value: v.option_value.trim(),
        sku: v.sku?.trim() || '',
        price_myr: Math.max(0, Number(v.price_myr || 0)),
        stock_qty: Math.max(0, parseInt(v.stock_qty ?? 0, 10) || 0),
        weight_grams: v.weight_grams ? Math.max(1, parseInt(v.weight_grams, 10)) : null,
        image_url: v.image_url?.trim() || '',
        sort_order: idx + 1,
        is_active: v.is_active !== false,
      },
    }));

  const keptIds = new Set(clean.filter((c) => c.id).map((c) => c.id));
  const removedIds = [...existingIds].filter((id) => !keptIds.has(id));

  // Update existing variants in place without altering stock_qty (stock is managed by sourcing purchases & orders)
  for (const item of clean.filter((c) => c.id)) {
    const { stock_qty: _ignoredStock, ...updatablePayload } = item.payload;
    const { error: updErr } = await client
      .from('product_variants')
      .update(updatablePayload)
      .eq('id', item.id)
      .eq('product_id', productId)
      .eq('merchant_id', merchantId);
    if (updErr) throw updErr;
  }

  const newPayloads = clean
    .filter((c) => !c.id)
    .map((c) => ({ ...c.payload, stock_qty: 0 }));
  if (newPayloads.length > 0) {
    const { error: insErr } = await client.from('product_variants').insert(newPayloads);
    if (insErr) throw insErr;
  }

  // Delete removed variants safely; if referenced by multi-variant cart conflict, deactivate instead
  if (removedIds.length > 0) {
    const { error: delErr } = await client
      .from('product_variants')
      .delete()
      .in('id', removedIds)
      .eq('product_id', productId)
      .eq('merchant_id', merchantId);
    if (delErr) {
      const { error: deactErr } = await client
        .from('product_variants')
        .update({ is_active: false, stock_qty: 0 })
        .in('id', removedIds)
        .eq('product_id', productId)
        .eq('merchant_id', merchantId);
      if (deactErr) throw deactErr;
    }
  }

  return fetchAllProductVariantsMerchant(productId);
}

export async function updateVariantStockMerchant(variantId, merchantId, stockQty) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_variants')
    .update({ stock_qty: Math.max(0, parseInt(stockQty, 10) || 0) })
    .eq('id', variantId)
    .eq('merchant_id', merchantId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function fetchMerchantProductQuestions(merchantId) {
  const client = assertSupabaseConfigured();
  if (!merchantId) return [];
  const { data, error } = await client
    .from('product_questions')
    .select(
      `
      *,
      profiles:asker_id ( id, full_name, email ),
      products:product_id ( id, name, slug )
    `
    )
    .eq('merchant_id', merchantId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchProductQuestions(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return [];
  const { data, error } = await supabase
    .from('product_questions')
    .select('*, profiles:asker_id ( id, full_name )')
    .eq('product_id', productId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function askProductQuestion({ productId, merchantId, askerId, question }) {
  const client = assertSupabaseConfigured();
  const q = question?.trim();
  if (!q) throw new Error('请输入您想提问的内容');
  const { data, error } = await client
    .from('product_questions')
    .insert({
      product_id: productId,
      merchant_id: merchantId,
      asker_id: askerId,
      question: q,
    })
    .select('*, profiles:asker_id ( id, full_name )')
    .single();
  if (error) throw error;
  return data;
}

export async function answerProductQuestion({ questionId, answer, responderId }) {
  const client = assertSupabaseConfigured();
  const a = answer?.trim();
  if (!a) throw new Error('请输入回复内容');
  const { data, error } = await client
    .from('product_questions')
    .update({
      answer: a,
      answered_by: responderId,
      answered_at: new Date().toISOString(),
    })
    .eq('id', questionId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function checkIsFollowingStore(merchantId, buyerId) {
  if (!isSupabaseConfigured || !supabase || !merchantId || !buyerId) return false;
  const { count } = await supabase
    .from('store_followers')
    .select('id', { count: 'exact', head: true })
    .eq('merchant_id', merchantId)
    .eq('buyer_id', buyerId);
  return (count || 0) > 0;
}

export async function toggleStoreFollow(merchantId, buyerId, currentlyFollowing) {
  const client = assertSupabaseConfigured();
  if (currentlyFollowing) {
    const { error } = await client
      .from('store_followers')
      .delete()
      .eq('merchant_id', merchantId)
      .eq('buyer_id', buyerId);
    if (error) throw error;
    return false;
  }
  const { error } = await client
    .from('store_followers')
    .insert({ merchant_id: merchantId, buyer_id: buyerId });
  if (error && error.code !== '23505') throw error;
  return true;
}

export async function trackProductView(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return;
  try {
    await supabase.rpc('track_product_view', { p_product_id: productId });
  } catch {
    // non-critical telemetry
  }
}

export async function trackProductCartAdd(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return;
  try {
    await supabase.rpc('track_product_cart_add', { p_product_id: productId });
  } catch {
    // non-critical telemetry
  }
}

export async function importProductLegacySalesViaRpc({
  productId,
  historicalCount,
  sourceNote = '其他平台历史累计销量迁移',
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('import_product_legacy_sales', {
    p_product_id: productId,
    p_historical_count: Number(historicalCount || 0),
    p_source_note: sourceNote,
  });
  if (error) throw error;
  return data;
}

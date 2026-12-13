import { assertSupabaseConfigured } from '../lib/supabase.js';

export async function fetchSourcingProducts({ includeInactive = false } = {}) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('sourcing_products')
    .select(
      '*, categories ( id, name ), sourcing_product_images ( id, image_url, alt_text, is_primary, sort_order )'
    )
    .order('created_at', { ascending: false });

  if (!includeInactive) query = query.eq('status', 'active');

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function saveSourcingProduct(payload, imageUrls = []) {
  const client = assertSupabaseConfigured();
  const cleanName = payload.name?.trim();
  const originalPrice = Number(payload.original_price_myr);
  const suggestedPrice = Number(payload.suggested_sale_price_myr);
  const stockQty = Number(payload.stock_qty);
  const lowStockThreshold = Number(payload.low_stock_threshold);
  const weightGrams = Number(payload.weight_grams);

  if (!cleanName) throw new Error('请填写商品名称');
  if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
    throw new Error('进货价必须大于 0');
  }
  if (!Number.isFinite(suggestedPrice) || suggestedPrice < originalPrice) {
    throw new Error('建议销售价不能低于进货价');
  }
  if (!Number.isInteger(stockQty) || stockQty < 0) {
    throw new Error('库存必须为大于或等于 0 的整数');
  }
  if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
    throw new Error('低库存预警线必须为大于或等于 0 的整数');
  }
  if (!Number.isInteger(weightGrams) || weightGrams < 0) {
    throw new Error('商品重量必须为大于或等于 0 的整数');
  }

  const record = {
    category_id: payload.category_id || null,
    name: cleanName,
    sku: payload.sku?.trim() || null,
    description: payload.description?.trim() || '',
    original_price_myr: originalPrice,
    suggested_sale_price_myr: suggestedPrice,
    stock_qty: stockQty,
    low_stock_threshold: lowStockThreshold,
    weight_grams: weightGrams,
    video_url: payload.video_url?.trim() || '',
    specs_json: Array.isArray(payload.specs_json)
      ? payload.specs_json
          .filter((spec) => spec.label?.trim() && spec.value?.trim())
          .map((spec) => ({ label: spec.label.trim(), value: spec.value.trim() }))
      : [],
    status: payload.status || 'draft',
  };

  let savedProduct;
  if (payload.id) {
    const { data, error } = await client
      .from('sourcing_products')
      .update(record)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    savedProduct = data;
  } else {
    const { data, error } = await client
      .from('sourcing_products')
      .insert(record)
      .select()
      .single();
    if (error) throw error;
    savedProduct = data;
  }

  const cleanImageUrls = imageUrls.map((url) => url.trim()).filter(Boolean);
  const { error: deleteError } = await client
    .from('sourcing_product_images')
    .delete()
    .eq('product_id', savedProduct.id);
  if (deleteError) throw deleteError;

  if (cleanImageUrls.length > 0) {
    const imageRows = cleanImageUrls.map((image_url, index) => ({
      product_id: savedProduct.id,
      image_url,
      alt_text: savedProduct.name,
      is_primary: index === 0,
      sort_order: index + 1,
    }));
    const { error: imageError } = await client
      .from('sourcing_product_images')
      .insert(imageRows);
    if (imageError) throw imageError;
  }

  return savedProduct;
}

export async function purchaseSourcingProducts(items, requestId) {
  const client = assertSupabaseConfigured();
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('进货车中没有商品');
  }
  if (!requestId) throw new Error('进货请求编号不能为空');

  const { data, error } = await client.rpc('purchase_sourcing_products', {
    p_items: items.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity,
      expected_unit_price_myr: item.expected_unit_price_myr,
    })),
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

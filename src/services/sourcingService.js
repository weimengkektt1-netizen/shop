import { assertSupabaseConfigured } from '../lib/supabase.js';

export async function fetchSourcingProducts({ includeInactive = false } = {}) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('sourcing_products')
    .select(
      '*, categories ( id, name ), sourcing_product_images ( id, image_url, alt_text, is_primary, sort_order ), sourcing_product_variants ( id, option_name, option_value, sku, original_price_myr, suggested_sale_price_myr, stock_qty, image_url, sort_order, is_active )'
    )
    .order('created_at', { ascending: false });

  if (!includeInactive) query = query.eq('status', 'active');

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((product) => ({
    ...product,
    sourcing_product_variants: [...(product.sourcing_product_variants || [])].sort(
      (a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)
    ),
  }));
}

export async function fetchSourcingProductById(productId, { includeInactive = false } = {}) {
  if (!productId) return null;
  const client = assertSupabaseConfigured();
  let query = client
    .from('sourcing_products')
    .select(
      '*, categories ( id, name ), sourcing_product_images ( id, image_url, alt_text, is_primary, sort_order ), sourcing_product_variants ( id, option_name, option_value, sku, original_price_myr, suggested_sale_price_myr, stock_qty, image_url, sort_order, is_active )'
    )
    .eq('id', productId);

  if (!includeInactive) query = query.eq('status', 'active');

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return {
    ...data,
    sourcing_product_variants: [...(data.sourcing_product_variants || [])].sort(
      (a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)
    ),
  };
}

export async function saveSourcingProduct(payload, imageUrls = [], variants = []) {
  const client = assertSupabaseConfigured();
  const cleanName = payload.name?.trim();
  const lowStockThreshold = Number(payload.low_stock_threshold);
  const weightGrams = Number(payload.weight_grams);

  if (!cleanName) throw new Error('请填写商品名称');
  if (!Array.isArray(variants) || variants.length < 1 || variants.length > 50) {
    throw new Error('每件商品必须设置 1 至 50 个规格');
  }
  if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
    throw new Error('低库存预警线必须为大于或等于 0 的整数');
  }
  if (!Number.isInteger(weightGrams) || weightGrams < 0) {
    throw new Error('商品重量必须为大于或等于 0 的整数');
  }

  const cleanVariants = variants.map((variant, index) => {
    const optionName = variant.option_name?.trim() || '规格';
    const optionValue = variant.option_value?.trim() || '';
    const originalPrice = Number(variant.original_price_myr);
    const suggestedPrice = Number(variant.suggested_sale_price_myr);
    const stockQty = Number(variant.stock_qty);
    if (!optionValue) throw new Error(`请填写第 ${index + 1} 个规格名称`);
    if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
      throw new Error(`第 ${index + 1} 个规格的进货价必须大于 0`);
    }
    if (!Number.isFinite(suggestedPrice) || suggestedPrice < originalPrice) {
      throw new Error(`第 ${index + 1} 个规格的建议销售价不能低于进货价`);
    }
    if (!Number.isInteger(stockQty) || stockQty < 0) {
      throw new Error(`第 ${index + 1} 个规格的库存必须是大于或等于 0 的整数`);
    }
    return {
      id: variant.id || null,
      option_name: optionName,
      option_value: optionValue,
      sku: variant.sku?.trim() || '',
      original_price_myr: originalPrice,
      suggested_sale_price_myr: suggestedPrice,
      stock_qty: stockQty,
      image_url: variant.image_url?.trim() || '',
      sort_order: index + 1,
    };
  });
  const uniqueOptions = new Set(
    cleanVariants.map(
      (variant) =>
        `${variant.option_name.toLocaleLowerCase()}::${variant.option_value.toLocaleLowerCase()}`
    )
  );
  if (uniqueOptions.size !== cleanVariants.length) {
    throw new Error('规格名称和规格值不能重复');
  }

  const originalPrice = Math.min(...cleanVariants.map((variant) => variant.original_price_myr));
  const suggestedPrice = Math.min(
    ...cleanVariants.map((variant) => variant.suggested_sale_price_myr)
  );
  const stockQty = cleanVariants.reduce((total, variant) => total + variant.stock_qty, 0);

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

  const { error: variantError } = await client.rpc('save_sourcing_product_variants', {
    p_product_id: savedProduct.id,
    p_variants: cleanVariants,
  });
  if (variantError) throw variantError;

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
      variant_id: item.variant_id,
      quantity: item.quantity,
      expected_unit_price_myr: item.expected_unit_price_myr,
    })),
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

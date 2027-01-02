import { assertSupabaseConfigured } from '../lib/supabase.js';
import { slugify } from '../lib/formatters.js';
import { validateMediaUpload } from '../lib/uploadValidation.js';
import { compressImageForUpload } from '../lib/imageCompression.js';
import { sanitizeMerchantOrderShipping } from '../lib/merchantOrderPrivacy.js';

export { sanitizeMerchantOrderShipping };

export async function fetchMerchantDashboardStats(merchantId) {
  const client = assertSupabaseConfigured();
  const [{ data: products, error: pErr }, { data: orders, error: oErr }] = await Promise.all([
    client
      .from('products')
      .select('id, name, stock_qty, low_stock_threshold, status, sold_count, price_myr')
      .eq('merchant_id', merchantId),
    client
      .from('orders')
      .select('id, order_number, total_myr, subtotal_myr, order_status, created_at')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false }),
  ]);

  if (pErr) throw pErr;
  if (oErr) throw oErr;

  const prodList = products || [];
  const orderList = orders || [];
  const validOrders = orderList.filter(
    (o) => !['cancelled', 'refunded', 'pending'].includes(o.order_status)
  );
  const totalRevenueMYR = validOrders.reduce((s, o) => s + Number(o.total_myr || 0), 0);
  const lowStockProducts = prodList.filter(
    (p) => p.status === 'active' && p.stock_qty <= p.low_stock_threshold
  );

  return {
    totalProducts: prodList.length,
    activeProducts: prodList.filter((p) => p.status === 'active').length,
    lowStockCount: lowStockProducts.length,
    lowStockProducts,
    totalOrders: orderList.length,
    pendingShipmentCount: orderList.filter((o) =>
      ['paid', 'processing'].includes(o.order_status)
    ).length,
    totalRevenueMYR,
    recentOrders: orderList.slice(0, 6),
    allOrders: orderList,
  };
}

export async function updateMerchantStoreProfile(merchantId, payload) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('merchants')
    .update({
      store_name: payload.store_name.trim(),
      description: payload.description?.trim() || '',
      logo_url: payload.logo_url?.trim() || null,
      banner_url: payload.banner_url?.trim() || null,
      ssm_registration_no: payload.ssm_registration_no?.trim() || null,
      state: payload.state,
      city: payload.city?.trim() || '',
    })
    .eq('id', merchantId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchMerchantProducts(merchantId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('products')
    .select(
      `
      *,
      categories ( id, name ),
      product_images ( id, image_url, is_primary, sort_order ),
      product_sales_counters ( * )
    `
    )
    .eq('merchant_id', merchantId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchMerchantProductById(merchantId, productId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('products')
    .select('*, product_images ( id, image_url, alt_text, is_primary, sort_order ), product_sales_counters ( * )')
    .eq('id', productId)
    .eq('merchant_id', merchantId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveMerchantProduct(merchantId, productPayload, imageUrls = []) {
  const client = assertSupabaseConfigured();
  const cleanUrls = imageUrls.map((u) => u.trim()).filter(Boolean);

  let savedProduct;
  if (productPayload.id) {
    const { data, error } = await client
      .from('products')
      .update({
        category_id: productPayload.category_id || null,
        name: productPayload.name.trim(),
        sku: productPayload.sku?.trim() || null,
        description: productPayload.description?.trim() || '',
        price_myr: Number(productPayload.price_myr),
        compare_at_price_myr: productPayload.compare_at_price_myr
          ? Number(productPayload.compare_at_price_myr)
          : null,
        low_stock_threshold: Number(productPayload.low_stock_threshold || 10),
        weight_grams: Number(productPayload.weight_grams || 500),
        video_url: productPayload.video_url?.trim() || '',
        specs_json: Array.isArray(productPayload.specs_json)
          ? productPayload.specs_json.filter((s) => s.label?.trim() && s.value?.trim())
          : [],
        status: productPayload.status || 'active',
      })
      .eq('id', productPayload.id)
      .eq('merchant_id', merchantId)
      .select()
      .single();
    if (error) throw error;
    savedProduct = data;

    await client.from('product_images').delete().eq('product_id', savedProduct.id);
  } else {
    const uniqueSlug = `${slugify(productPayload.name)}-${Date.now().toString(36)}`;
    const { data, error } = await client
      .from('products')
      .insert({
        merchant_id: merchantId,
        category_id: productPayload.category_id || null,
        name: productPayload.name.trim(),
        slug: uniqueSlug,
        sku: productPayload.sku?.trim() || null,
        description: productPayload.description?.trim() || '',
        price_myr: Number(productPayload.price_myr),
        compare_at_price_myr: productPayload.compare_at_price_myr
          ? Number(productPayload.compare_at_price_myr)
          : null,
        low_stock_threshold: Number(productPayload.low_stock_threshold || 10),
        weight_grams: Number(productPayload.weight_grams || 500),
        video_url: productPayload.video_url?.trim() || '',
        specs_json: Array.isArray(productPayload.specs_json)
          ? productPayload.specs_json.filter((s) => s.label?.trim() && s.value?.trim())
          : [],
        status: productPayload.status || 'active',
      })
      .select()
      .single();
    if (error) throw error;
    savedProduct = data;
  }

  if (cleanUrls.length > 0) {
    const imgRows = cleanUrls.map((url, idx) => ({
      product_id: savedProduct.id,
      image_url: url,
      is_primary: idx === 0,
      sort_order: idx + 1,
    }));
    const { error: imgErr } = await client.from('product_images').insert(imgRows);
    if (imgErr) throw imgErr;
  }

  return savedProduct;
}

export async function uploadProductMediaFile(userId, file, { allowVideo = false } = {}) {
  const client = assertSupabaseConfigured();
  const preparedFile = await compressImageForUpload(file, { maxDimension: 1400, quality: 0.82 });
  const { ext } = validateMediaUpload(preparedFile, { allowVideo });
  const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error: uploadErr } = await client.storage
    .from('marketplace-media')
    .upload(filePath, preparedFile, { upsert: false, contentType: preparedFile.type });
  if (uploadErr) throw uploadErr;

  const { data } = client.storage.from('marketplace-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function deleteMerchantProduct(merchantId, productId) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('products')
    .delete()
    .eq('id', productId)
    .eq('merchant_id', merchantId);
  if (error) throw error;
}

export async function updateMerchantProductPrice(merchantId, productId, priceMyr) {
  const client = assertSupabaseConfigured();
  const parsed = Math.round(Number(priceMyr) * 100) / 100;
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('请输入大于 0 的有效售价');
  }
  const { data, error } = await client
    .from('products')
    .update({ price_myr: parsed })
    .eq('id', productId)
    .eq('merchant_id', merchantId)
    .select('id, price_myr')
    .single();
  if (error) throw error;
  return data;
}

export async function updateMerchantVariantPrice(merchantId, productId, variantId, priceMyr) {
  const client = assertSupabaseConfigured();
  const parsed = Math.round(Number(priceMyr) * 100) / 100;
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('请输入大于 0 的有效规格售价');
  }

  // Verify ownership of parent product before updating variant price
  const { data: prod, error: prodErr } = await client
    .from('products')
    .select('id')
    .eq('id', productId)
    .eq('merchant_id', merchantId)
    .maybeSingle();
  if (prodErr) throw prodErr;
  if (!prod) throw new Error('无权修改该商品规格售价');

  const { data: updatedVariant, error } = await client
    .from('product_variants')
    .update({ price_myr: parsed })
    .eq('id', variantId)
    .eq('product_id', productId)
    .select('id, price_myr')
    .single();
  if (error) throw error;

  // Keep parent product's base display price in sync with lowest active variant price
  const { data: allVars } = await client
    .from('product_variants')
    .select('price_myr, is_active')
    .eq('product_id', productId);
  const activePrices = (allVars || [])
    .filter((v) => v.is_active !== false && Number(v.price_myr) > 0)
    .map((v) => Number(v.price_myr));
  let syncedBasePrice = parsed;
  if (activePrices.length > 0) {
    syncedBasePrice = Math.min(...activePrices);
    await client
      .from('products')
      .update({ price_myr: syncedBasePrice })
      .eq('id', productId)
      .eq('merchant_id', merchantId);
  }

  return { variant: updatedVariant, productPriceMyr: syncedBasePrice };
}

export async function updateMerchantProductStock(merchantId, productId, stockQty) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('products')
    .update({ stock_qty: Math.max(0, Number(stockQty) || 0) })
    .eq('id', productId)
    .eq('merchant_id', merchantId);
  if (error) throw error;
}

export async function fetchMerchantOrders(merchantId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('orders')
    .select(
      `
      *,
      order_items ( id, product_id, product_name_snapshot, variant_id, variant_label, unit_price_myr, quantity, line_total_myr )
    `
    )
    .eq('merchant_id', merchantId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(sanitizeMerchantOrderShipping);
}

export async function toggleMerchantProductStatus(merchantId, productId, nextStatus) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('products')
    .update({ status: nextStatus })
    .eq('id', productId)
    .eq('merchant_id', merchantId);
  if (error) throw error;
}

export async function updateMerchantOrderStatus(
  _merchantId,
  orderId,
  orderStatus,
  tracking = null
) {
  const client = assertSupabaseConfigured();
  const { error } = await client.rpc('merchant_update_order_status', {
    p_order_id: orderId,
    p_next_status: orderStatus,
    p_courier_name: tracking?.courier_name ?? null,
    p_tracking_number: tracking?.tracking_number ?? null,
  });
  if (error) throw error;
}

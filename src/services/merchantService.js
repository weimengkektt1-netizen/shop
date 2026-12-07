import { assertSupabaseConfigured } from '../lib/supabase.js';
import { slugify } from '../lib/formatters.js';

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
  const validOrders = orderList.filter((o) => o.order_status !== 'cancelled');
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
        stock_qty: Number(productPayload.stock_qty || 0),
        low_stock_threshold: Number(productPayload.low_stock_threshold || 10),
        weight_grams: Number(productPayload.weight_grams || 500),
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
        stock_qty: Number(productPayload.stock_qty || 0),
        low_stock_threshold: Number(productPayload.low_stock_threshold || 10),
        weight_grams: Number(productPayload.weight_grams || 500),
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

export async function uploadProductMediaFile(userId, file) {
  const client = assertSupabaseConfigured();
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error: uploadErr } = await client.storage
    .from('marketplace-media')
    .upload(filePath, file, { upsert: false });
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
      order_items ( id, product_name_snapshot, unit_price_myr, quantity, line_total_myr )
    `
    )
    .eq('merchant_id', merchantId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateMerchantOrderStatus(
  merchantId,
  orderId,
  orderStatus,
  tracking = null
) {
  const client = assertSupabaseConfigured();
  const payload = { order_status: orderStatus };
  if (tracking) {
    if (tracking.courier_name !== undefined) payload.courier_name = tracking.courier_name;
    if (tracking.tracking_number !== undefined) payload.tracking_number = tracking.tracking_number;
  }
  if (orderStatus === 'shipped') {
    payload.shipped_at = new Date().toISOString();
  }
  const { error } = await client
    .from('orders')
    .update(payload)
    .eq('id', orderId)
    .eq('merchant_id', merchantId);
  if (error) throw error;
}

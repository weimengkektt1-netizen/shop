import { assertSupabaseConfigured } from '../lib/supabase.js';
import { parseCsvLine } from '../lib/csvUtils.js';
import { downloadCSVFile } from './csvProductService.js';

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
    if (!optionValue) throw new Error(`请填写第 ${index + 1} 个规格名称`);
    if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
      throw new Error(`第 ${index + 1} 个规格的进货价必须大于 0`);
    }
    if (!Number.isFinite(suggestedPrice) || suggestedPrice < originalPrice) {
      throw new Error(`第 ${index + 1} 个规格的建议销售价不能低于进货价`);
    }
    return {
      id: variant.id || null,
      option_name: optionName,
      option_value: optionValue,
      sku: variant.sku?.trim() || '',
      original_price_myr: originalPrice,
      suggested_sale_price_myr: suggestedPrice,
      stock_qty: 0,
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

  const record = {
    category_id: payload.category_id || null,
    name: cleanName,
    sku: payload.sku?.trim() || null,
    description: payload.description?.trim() || '',
    original_price_myr: originalPrice,
    suggested_sale_price_myr: suggestedPrice,
    stock_qty: 0,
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

export async function deleteSourcingProduct(productId) {
  const client = assertSupabaseConfigured();
  if (!productId) throw new Error('选品商品编号不能为空');

  const { data, error } = await client.rpc('delete_sourcing_product', {
    p_product_id: productId,
  });
  if (error) throw error;
  return data;
}

const PROXY_MERCHANT_STORAGE_KEY = 'myyoupin_admin_sourcing_merchant_id';

export function readSelectedProxyMerchantId() {
  try {
    return sessionStorage.getItem(PROXY_MERCHANT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function writeSelectedProxyMerchantId(merchantId) {
  try {
    if (merchantId) {
      sessionStorage.setItem(PROXY_MERCHANT_STORAGE_KEY, merchantId);
    } else {
      sessionStorage.removeItem(PROXY_MERCHANT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchActiveMerchantsForSourcingProxy() {
  const client = assertSupabaseConfigured();
  const [{ data: merchants, error: mErr }, { data: wallets, error: wErr }] = await Promise.all([
    client
      .from('merchants')
      .select(
        'id, owner_id, store_name, slug, status, profiles:owner_id ( id, full_name, email, phone )'
      )
      .eq('status', 'active')
      .order('store_name', { ascending: true }),
    client.from('wallets').select('user_id, balance_myr, earnings_balance_myr, frozen_myr'),
  ]);
  if (mErr) throw mErr;
  if (wErr) throw wErr;

  const walletByUser = new Map((wallets || []).map((w) => [w.user_id, w]));
  return (merchants || []).map((m) => ({
    ...m,
    wallet: walletByUser.get(m.owner_id) || {
      user_id: m.owner_id,
      balance_myr: 0,
      earnings_balance_myr: 0,
      frozen_myr: 0,
    },
  }));
}

export async function purchaseSourcingProducts(items, requestId, targetMerchantId = null) {
  const client = assertSupabaseConfigured();
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('进货车中没有商品');
  }
  if (!requestId) throw new Error('进货请求编号不能为空');

  const rpcPayload = {
    p_items: items.map((item) => ({
      product_id: item.product_id,
      variant_id: item.variant_id,
      quantity: item.quantity,
      expected_unit_price_myr: item.expected_unit_price_myr,
    })),
    p_request_id: requestId,
  };
  if (targetMerchantId) {
    rpcPayload.p_target_merchant_id = targetMerchantId;
  }

  const { data, error } = await client.rpc('purchase_sourcing_products', rpcPayload);
  if (error) throw error;
  return data;
}

const SOURCING_CSV_HEADERS = [
  'name',
  'sku',
  'category_name',
  'variant_option_name',
  'variant_option_value',
  'variant_sku',
  'original_price_myr',
  'suggested_sale_price_myr',
  'weight_grams',
  'status',
  'image_url',
  'variant_image_url',
  'description',
];

export function downloadSourcingImportTemplateCSV() {
  const sampleRows = [
    SOURCING_CSV_HEADERS.join(','),
    '"示例：304不锈钢保温杯 500ml",SRC-CUP-01,生活用品,颜色,曜石黑,SRC-CUP-01-BLK,28.00,49.90,380,active,https://example.com/cup.jpg,https://example.com/cup-black.jpg,"食品级 304 不锈钢内胆，长效保温 12 小时"',
    '"示例：304不锈钢保温杯 500ml",SRC-CUP-01,生活用品,颜色,奶油白,SRC-CUP-01-WHT,28.00,49.90,380,active,https://example.com/cup.jpg,https://example.com/cup-white.jpg,"食品级 304 不锈钢内胆，长效保温 12 小时"',
  ];
  downloadCSVFile('myyoupin-sourcing-import-template.csv', `\uFEFF${sampleRows.join('\r\n')}`);
}

export async function importSourcingProductsFromCSV(csvText, categories = []) {
  const rawLines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length < 2) {
    throw new Error('CSV 文件至少需要包含表头与 1 行商品数据');
  }

  const headers = parseCsvLine(rawLines[0]).map((h) => h.trim().toLowerCase());
  const idx = (key) => headers.indexOf(key);
  const nameIdx = idx('name');
  const origIdx = idx('original_price_myr');
  const suggIdx = idx('suggested_sale_price_myr');
  if (nameIdx < 0 || origIdx < 0 || suggIdx < 0) {
    throw new Error('CSV 必须包含 name、original_price_myr、suggested_sale_price_myr 列');
  }

  const catLookup = new Map();
  (categories || []).forEach((c) => {
    if (c.name) catLookup.set(c.name.trim().toLowerCase(), c.id);
    if (c.slug) catLookup.set(c.slug.trim().toLowerCase(), c.id);
  });

  const grouped = new Map();
  for (let i = 1; i < rawLines.length; i += 1) {
    const cols = parseCsvLine(rawLines[i]);
    const name = (cols[nameIdx] || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const origPrice = Number(cols[origIdx]);
    const suggPrice = Number(cols[suggIdx]);
    if (!Number.isFinite(origPrice) || origPrice <= 0) {
      throw new Error(`第 ${i + 1} 行「${name}」进货价无效`);
    }
    if (!Number.isFinite(suggPrice) || suggPrice < origPrice) {
      throw new Error(`第 ${i + 1} 行「${name}」建议销售价不能低于进货价`);
    }

    const catRaw = (cols[idx('category_name')] || '').trim().toLowerCase();
    const statusRaw = (cols[idx('status')] || 'active').trim().toLowerCase();
    const status = ['active', 'draft', 'archived'].includes(statusRaw) ? statusRaw : 'active';
    const weightVal = Number(cols[idx('weight_grams')]);
    const weightGrams = Number.isFinite(weightVal) && weightVal >= 0 ? Math.floor(weightVal) : 500;
    const imgUrl = (cols[idx('image_url')] || '').trim();
    const varImgUrl = (cols[idx('variant_image_url')] || '').trim();

    if (!grouped.has(key)) {
      grouped.set(key, {
        payload: {
          name,
          sku: (cols[idx('sku')] || '').trim() || null,
          category_id: catLookup.get(catRaw) || null,
          description: (cols[idx('description')] || '').trim(),
          weight_grams: weightGrams,
          low_stock_threshold: 10,
          video_url: '',
          specs_json: [],
          status,
        },
        imageUrls: imgUrl ? [imgUrl] : [],
        variants: [],
      });
    }

    const entry = grouped.get(key);
    if (imgUrl && !entry.imageUrls.includes(imgUrl)) {
      entry.imageUrls.push(imgUrl);
    }
    entry.variants.push({
      option_name: (cols[idx('variant_option_name')] || '').trim() || '规格',
      option_value: (cols[idx('variant_option_value')] || '').trim() || '默认规格',
      sku: (cols[idx('variant_sku')] || '').trim(),
      original_price_myr: origPrice,
      suggested_sale_price_myr: suggPrice,
      image_url: varImgUrl,
    });
  }

  if (grouped.size === 0) {
    throw new Error('未在 CSV 中解析到有效的选品商品行');
  }

  let importedCount = 0;
  let variantCount = 0;
  for (const entry of grouped.values()) {
    await saveSourcingProduct(entry.payload, entry.imageUrls, entry.variants);
    importedCount += 1;
    variantCount += entry.variants.length;
  }

  return { importedCount, variantCount };
}

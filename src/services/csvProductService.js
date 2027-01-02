import { assertSupabaseConfigured } from '../lib/supabase.js';
import { slugify } from '../lib/formatters.js';
import { exportMerchantProductsToCSV, parseCsvLine } from '../lib/csvUtils.js';
import { nativeSaveTextFile } from '../lib/nativeApp.js';

export { exportMerchantProductsToCSV, parseCsvLine };

export function downloadCSVFile(filename, csvText) {
  if (nativeSaveTextFile(filename, 'text/csv;charset=utf-8', csvText)) {
    return;
  }
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadProductImportTemplateCSV() {
  const header = 'name,sku,category_name,price_myr,compare_at_price_myr,stock_qty,weight_grams,status,description';
  const sample = '"南洋炭烤白咖啡 15条装","SKU-COFFEE-01","南洋美食与茶叶",28.90,36.00,100,600,active,"怡保传统风味，香浓顺滑"';
  downloadCSVFile('myyoupin-products-template.csv', `\uFEFF${header}\n${sample}\n`);
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(field);
      field = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

export async function importMerchantProductsFromCSV(merchantId, csvText, categories = []) {
  const client = assertSupabaseConfigured();
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV 至少需要表头和一行商品数据');
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const catMap = new Map(
    (categories || []).map((c) => [c.name.trim().toLowerCase(), c.id])
  );
  const fallbackCatId = categories?.[0]?.id || null;
  if (!fallbackCatId) {
    throw new Error('缺少可用商品分类，请先确保平台分类已加载');
  }

  const toInsert = [];
  for (let idx = 1; idx < rows.length; idx++) {
    const cols = rows[idx];
    const row = {};
    headers.forEach((h, i) => {
      row[h] = (cols[i] ?? '').trim();
    });
    if (!row.name || !row.price_myr) continue;
    const price = Number(row.price_myr);
    if (!Number.isFinite(price) || price < 0) continue;

    const compareAt = row.compare_at_price_myr ? Number(row.compare_at_price_myr) : null;
    const stock = Math.max(0, parseInt(row.stock_qty || '10', 10) || 0);
    const weight = Math.max(1, parseInt(row.weight_grams || '500', 10) || 500);
    const rawStatus = (row.status || '').toLowerCase();
    const allowedStatus =
      rawStatus === 'inactive'
        ? 'archived'
        : ['active', 'draft', 'archived'].includes(rawStatus)
          ? rawStatus
          : 'active';

    toInsert.push({
      merchant_id: merchantId,
      category_id: catMap.get((row.category_name || '').toLowerCase()) || fallbackCatId,
      name: row.name,
      slug: slugify(`${row.name}-${Date.now().toString(36).slice(-4)}-${idx}`),
      sku: row.sku || `SKU-${Date.now().toString(36).toUpperCase()}-${idx}`,
      price_myr: price,
      compare_at_price_myr:
        Number.isFinite(compareAt) && compareAt > price ? compareAt : null,
      stock_qty: stock,
      weight_grams: weight,
      status: allowedStatus,
      description: row.description || row.name,
    });
  }

  if (toInsert.length === 0) {
    throw new Error('未解析出有效商品行，请检查 CSV 列格式（需包含 name, price_myr）');
  }

  const { data, error } = await client.from('products').insert(toInsert).select('id, name');
  if (error) throw error;
  return { importedCount: data?.length || 0 };
}

export async function batchShipMerchantOrdersViaRpc(shipments = []) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('merchant_batch_ship_orders', {
    p_shipments: shipments,
  });
  if (error) throw error;
  return data;
}

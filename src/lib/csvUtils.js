const CSV_HEADERS = [
  'name',
  'sku',
  'category_name',
  'price_myr',
  'compare_at_price_myr',
  'stock_qty',
  'weight_grams',
  'status',
  'description',
];

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function exportMerchantProductsToCSV(products = []) {
  const rows = [CSV_HEADERS.join(',')];
  for (const p of products) {
    rows.push(
      [
        p.name,
        p.sku || '',
        p.categories?.name || '',
        p.price_myr ?? 0,
        p.compare_at_price_myr ?? '',
        p.stock_qty ?? 0,
        p.weight_grams ?? 500,
        p.status || 'active',
        p.description || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return `\uFEFF${rows.join('\n')}`;
}

export function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export const SALES_DISPLAY_MODES = {
  actual: {
    id: 'actual',
    label: '真实销量',
    badgeLabel: '真实成交',
    shortTag: '',
    description: '严格读取系统订单真实成交数（actual_sold_count）',
    isSimulated: false,
  },
  simulation: {
    id: 'simulation',
    label: '模拟展示',
    badgeLabel: '模拟展示数据',
    shortTag: '模拟展示',
    description: '使用独立模拟计数展示，不影响真实订单、营收与佣金',
    isSimulated: true,
  },
  test: {
    id: 'test',
    label: '测试数据',
    badgeLabel: '测试环境数据',
    shortTag: '测试数据',
    description: '用于运营或联调展示的测试环境数据，与真实订单物理隔离',
    isSimulated: true,
  },
};

export function extractSalesCounter(product) {
  const raw = product?.product_sales_counters;
  if (Array.isArray(raw)) return raw[0] || null;
  if (raw && typeof raw === 'object') return raw;
  return null;
}

/**
 * Resolves storefront sales display state cleanly from product + counter row.
 * Note: actualCount always reflects system-recorded actual_sold_count / sold_count.
 */
export function getSalesDisplayInfo(product) {
  const actualCount = Number(product?.actual_sold_count ?? product?.sold_count ?? 0);
  const counter = extractSalesCounter(product);

  const enabled = counter ? Boolean(counter.enable_sales_counter) : true;
  const mode = SALES_DISPLAY_MODES[counter?.sales_display_mode] ? counter.sales_display_mode : 'actual';
  const modeMeta = SALES_DISPLAY_MODES[mode];

  if (!enabled) {
    return {
      enabled: false,
      mode,
      count: 0,
      actualCount,
      isSimulated: modeMeta.isSimulated,
      badgeLabel: modeMeta.badgeLabel,
      shortTag: modeMeta.shortTag,
      counter,
    };
  }

  if (mode === 'actual') {
    return {
      enabled: true,
      mode: 'actual',
      count: actualCount,
      actualCount,
      isSimulated: false,
      badgeLabel: modeMeta.badgeLabel,
      shortTag: '',
      counter,
    };
  }

  let effectiveDisplay = Number(counter?.display_sold_count ?? 0);
  if (
    counter?.auto_increment &&
    Number(counter?.increment_interval) >= 1 &&
    Number(counter?.increment_amount) >= 1 &&
    counter?.last_incremented_at
  ) {
    const elapsedMs = Date.now() - new Date(counter.last_incremented_at).getTime();
    const intervalMs = Number(counter.increment_interval) * 60 * 1000;
    if (elapsedMs >= intervalMs) {
      const steps = Math.floor(elapsedMs / intervalMs);
      effectiveDisplay += steps * Number(counter.increment_amount);
    }
  }

  return {
    enabled: true,
    mode,
    count: effectiveDisplay,
    actualCount,
    isSimulated: true,
    badgeLabel: modeMeta.badgeLabel,
    shortTag: modeMeta.shortTag,
    counter,
  };
}

import { useMemo } from 'react';
import { formatMYR } from '../../lib/formatters.js';
import { ORDER_STATUS_LABELS } from '../../lib/constants.js';

function toMalaysiaDateKey(dateInput) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(
      new Date(dateInput)
    );
  } catch {
    return '';
  }
}

export default function SalesAnalyticsPanel({ orders = [], title = '销售趋势与订单分析 (MYR)' }) {
  const summary = useMemo(() => {
    const valid = orders.filter(
      (o) => !['cancelled', 'refunded', 'pending'].includes(o.order_status)
    );
    const totalSales = valid.reduce((s, o) => s + Number(o.total_myr || 0), 0);
    const avgOrder = valid.length > 0 ? totalSales / valid.length : 0;

    // Group last 7 days in Malaysia timezone (MYT / UTC+8)
    const dailyMap = new Map();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 3600 * 1000);
      const key = toMalaysiaDateKey(d);
      if (key) dailyMap.set(key, 0);
    }
    for (const o of valid) {
      const key = toMalaysiaDateKey(o.created_at);
      if (dailyMap.has(key)) {
        dailyMap.set(key, dailyMap.get(key) + Number(o.total_myr || 0));
      }
    }
    const daily = Array.from(dailyMap.entries()).map(([date, amount]) => ({
      date: date.slice(5),
      amount,
    }));
    const maxDaily = Math.max(1, ...daily.map((d) => d.amount));

    // Group by status
    const statusCounts = {};
    for (const o of orders) {
      statusCounts[o.order_status] = (statusCounts[o.order_status] || 0) + 1;
    }

    return { totalSales, avgOrder, validCount: valid.length, daily, maxDaily, statusCounts };
  }, [orders]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500">有效成交总额 (GMV)</div>
          <div className="text-2xl font-extrabold text-brand-600 mt-1">
            {formatMYR(summary.totalSales)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500">有效订单数</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {summary.validCount} 笔
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500">平均客单价</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {formatMYR(summary.avgOrder)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-card">
          <h3 className="text-sm font-bold text-slate-900 mb-5">{title} · 近 7 日趋势</h3>
          <div className="h-52 flex items-end gap-3">
            {summary.daily.map((d) => {
              const heightPct = Math.max(6, Math.round((d.amount / summary.maxDaily) * 100));
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div className="text-[10px] font-semibold text-slate-500">
                    {d.amount > 0 ? `RM ${Math.round(d.amount)}` : ''}
                  </div>
                  <div className="w-full max-w-[44px] bg-slate-100 rounded-t-xl h-36 flex items-end overflow-hidden">
                    <div
                      style={{ height: `${d.amount > 0 ? heightPct : 4}%` }}
                      className={`w-full rounded-t-xl transition-all ${
                        d.amount > 0 ? 'bg-brand-500' : 'bg-slate-200'
                      }`}
                    />
                  </div>
                  <div className="text-xs text-slate-500">{d.date}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4">
          <h3 className="text-sm font-bold text-slate-900">订单状态分布</h3>
          {orders.length === 0 ? (
            <p className="text-xs text-slate-500">暂无订单统计数据</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(summary.statusCounts).map(([status, count]) => {
                const pct = Math.round((count / orders.length) * 100);
                return (
                  <div key={status} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        {ORDER_STATUS_LABELS[status] || status}
                      </span>
                      <span className="text-slate-500">
                        {count} 笔 ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-brand-500 rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

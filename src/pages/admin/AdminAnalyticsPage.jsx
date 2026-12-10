import { useEffect, useState } from 'react';
import { Download, Flame, Store } from 'lucide-react';
import { fetchAdminOverview } from '../../services/adminService.js';
import { formatMYR } from '../../lib/formatters.js';
import SalesAnalyticsPanel from '../../components/common/SalesAnalyticsPanel.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminAnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAdminOverview()
      .then(setData)
      .catch((err) => setError(err.message || '加载平台统计报表失败'))
      .finally(() => setLoading(false));
  }, []);

  const handleExportSummaryCsv = () => {
    if (!data?.merchantRankings?.length) return;
    const headers = ['排名', '商家店铺名', '状态', '有效订单数', '总交易额(RM)'];
    const escapeCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = data.merchantRankings.map((m, idx) =>
      [idx + 1, m.store_name, m.status, m.orderCount, Number(m.gmvMYR || 0).toFixed(2)]
        .map(escapeCell)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `myyoupin-merchant-rankings-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台数据报表与业绩排行</h2>
          <p className="text-xs text-slate-500">
            实时汇总全站 GMV 趋势、今日成交数据、入驻商家业绩排名与商品真实成交排行
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportSummaryCsv}
          disabled={!data?.merchantRankings?.length}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" /> 导出商家排行榜 CSV
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <SalesAnalyticsPanel orders={data?.allOrders || []} title="全平台销售与交易分析" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Merchant Rankings */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Store className="w-4 h-4 text-brand-500" />
              商家交易额排行榜 (Top 10)
            </h3>
            <span className="text-[11px] text-slate-400">剔除已取消订单</span>
          </div>
          {!data?.merchantRankings?.length ? (
            <p className="text-xs text-slate-500 py-4">暂无商家销售数据</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.merchantRankings.map((m, idx) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg font-bold flex items-center justify-center shrink-0 ${
                        idx < 3
                          ? 'bg-brand-50 text-brand-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{m.store_name}</div>
                      <div className="text-[11px] text-slate-500">{m.orderCount} 笔有效订单</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge value={m.status} type="account" />
                    <span className="font-extrabold text-brand-600 min-w-20 text-right">
                      {formatMYR(m.gmvMYR)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Selling Products */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Flame className="w-4 h-4 text-brand-500" />
              全站商品真实销量排行 (Top 10)
            </h3>
            <span className="text-[11px] text-slate-400">仅统计真实成交量</span>
          </div>
          {!data?.topProducts?.length ? (
            <p className="text-xs text-slate-500 py-4">暂无商品销量数据</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.topProducts.map((p, idx) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg font-bold flex items-center justify-center shrink-0 ${
                        idx < 3
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {p.store_name} · {formatMYR(p.price_myr)} · 库存 {p.stock_qty}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-extrabold text-emerald-700">
                      已售 {p.actual_sold_count} 件
                    </div>
                    <StatusBadge value={p.status} type="product" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

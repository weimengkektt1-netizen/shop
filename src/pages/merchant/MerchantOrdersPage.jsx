import { useEffect, useMemo, useState } from 'react';
import { Truck, Search, Download, Printer, ExternalLink, X, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchMerchantOrders } from '../../services/merchantService.js';
import { downloadCSVFile } from '../../services/csvProductService.js';
import {
  buildCarrierTrackingUrl,
  fetchEnabledShippingCarriers,
} from '../../services/logisticsService.js';
import {
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function MerchantOrdersPage() {
  const { merchantInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [carriers, setCarriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [slipOrder, setSlipOrder] = useState(null);

  const load = async () => {
    if (!merchantInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [data, carrierList] = await Promise.all([
        fetchMerchantOrders(merchantInfo.id),
        fetchEnabledShippingCarriers().catch(() => []),
      ]);
      setOrders(data);
      setCarriers(carrierList);
    } catch (err) {
      setError(err.message || '加载店铺订单失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [merchantInfo?.id]);

  const orderCategories = useMemo(
    () => [
      { id: 'all', label: '全部订单' },
      ...ORDER_STATUS_FLOW.map((st) => ({
        id: st,
        label: ORDER_STATUS_LABELS[st] || st,
      })),
    ],
    []
  );

  const statusCounts = useMemo(() => {
    const counts = { all: orders.length };
    ORDER_STATUS_FLOW.forEach((st) => {
      counts[st] = 0;
    });
    orders.forEach((o) => {
      if (o.order_status) {
        counts[o.order_status] = (counts[o.order_status] || 0) + 1;
      }
    });
    return counts;
  }, [orders]);

  const visibleOrders = orders.filter((o) => {
    if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      o.order_number?.toLowerCase().includes(q) ||
      o.shipping_snapshot?.recipient_name?.toLowerCase().includes(q) ||
      o.shipping_snapshot?.phone?.toLowerCase().includes(q) ||
      o.tracking_number?.toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      '订单号',
      '下单时间',
      '订单状态',
      '支付状态',
      '商品明细',
      '收件人',
      '联系电话',
      '收货地址',
      '物流公司',
      '运单号',
      '订单总额(RM)',
    ];
    const rows = visibleOrders.map((o) => {
      const s = o.shipping_snapshot || {};
      const itemsSummary = (o.order_items || [])
        .map(
          (it) =>
            `${it.product_name_snapshot}${it.variant_label ? `(${it.variant_label})` : ''} x${it.quantity}`
        )
        .join(' | ');
      return [
        o.order_number,
        formatDateTimeMY(o.created_at),
        ORDER_STATUS_LABELS[o.order_status] || o.order_status,
        PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status,
        itemsSummary,
        s.recipient_name || '',
        s.phone || '',
        `${s.address_line_1 || ''} ${s.address_line_2 || ''}, ${s.postcode || ''} ${s.city || ''}, ${s.state || ''}`.trim(),
        o.courier_name || '',
        o.tracking_number || '',
        Number(o.total_myr || 0).toFixed(2),
      ]
        .map(esc)
        .join(',');
    });
    downloadCSVFile(
      `${merchantInfo?.slug || 'store'}-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${headers.map(esc).join(',')}\r\n${rows.join('\r\n')}`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">店铺订单详情查看</h2>
          <p className="text-xs text-slate-500">
            仅支持查看本店订单详情、物流进度、打印发货单与导出 CSV；一切订单状态与物流信息统一由平台管理员更新
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索订单号/收件人/电话/运单..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>
          <button
            type="button"
            disabled={visibleOrders.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 导出 CSV
          </button>
        </div>
      </div>

      {/* Read-Only Governance Banner */}
      <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span>
          当前页面为只读模式：商家仅可查看订单与物流详情，如需修改订单状态或更新物流单号，请由网站管理员在后台统一处理。
        </span>
      </div>

      {/* Order Status Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {orderCategories.map((cat) => {
          const isActive = statusFilter === cat.id;
          const count = statusCounts[cat.id] ?? 0;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setStatusFilter(cat.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                isActive
                  ? 'bg-brand-500 text-white border-brand-500 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span>{cat.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : visibleOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500 space-y-3">
          <div>
            {statusFilter === 'all'
              ? '当前筛选下暂无店铺订单'
              : `「${ORDER_STATUS_LABELS[statusFilter] || statusFilter}」分类下暂无店铺订单`}
          </div>
          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="px-4 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
            >
              查看全部订单 ({statusCounts.all})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const ship = order.shipping_snapshot || {};
            const matchedCarrier = carriers.find(
              (c) => c.code === order.courier_code || c.name === order.courier_name
            );
            const trackingUrl = buildCarrierTrackingUrl(matchedCarrier, order.tracking_number);

            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                      <span>{order.order_number}</span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {formatDateTimeMY(order.created_at)} · 收件人：{ship.recipient_name}{' '}
                      {ship.phone ? `(${ship.phone})` : ''} · {ship.state}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSlipOrder(order)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      <Printer className="w-3.5 h-3.5" /> 发货单
                    </button>
                    <StatusBadge value={order.order_status} type="order" />
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-700">
                  {(order.order_items || []).map((item) => (
                    <div key={item.id} className="flex justify-between gap-2">
                      <div>
                        <span className="font-medium text-slate-900">
                          {item.product_name_snapshot}
                        </span>
                        {item.variant_label && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 text-[10px] font-semibold">
                            {item.variant_label}
                          </span>
                        )}
                        <span className="ml-2 text-slate-500">× {item.quantity}</span>
                      </div>
                      <span className="font-semibold shrink-0">
                        {formatMYR(item.line_total_myr)}
                      </span>
                    </div>
                  ))}
                  {order.notes && (
                    <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200/70 text-amber-900">
                      买家留言：{order.notes}
                    </div>
                  )}
                </div>

                {/* Read-only Logistics Info */}
                {order.courier_name || order.tracking_number ? (
                  <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      物流：{order.courier_name || '-'} · 运单号：
                      <span className="font-mono font-semibold text-slate-900">
                        {order.tracking_number || '待管理员录入'}
                      </span>
                    </span>
                    {trackingUrl && (
                      <a
                        href={trackingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-semibold"
                      >
                        查看物流 <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-xl bg-slate-50/70 border border-slate-200/60 flex items-center gap-1.5 text-xs text-slate-400">
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span>物流信息与订单状态由平台管理员统一更新</span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                  <span>
                    地址：{ship.address_line_1}
                    {ship.address_line_2 ? `, ${ship.address_line_2}` : ''}, {ship.postcode}{' '}
                    {ship.city}, {ship.state}
                  </span>
                  <span className="font-bold text-brand-600 text-sm">
                    总额：{formatMYR(order.total_myr)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Printable Packing Slip Modal */}
      {slipOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 print:hidden">
              <h3 className="text-base font-bold text-slate-900">店铺发货装箱单 (Packing Slip)</h3>
              <button
                type="button"
                onClick={() => setSlipOrder(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {merchantInfo?.store_name || 'MYYouPin 认证商家'}
                  </div>
                  <div className="text-slate-500">订单号：{slipOrder.order_number}</div>
                </div>
                <div className="text-right text-slate-500">
                  <div>{formatDateTimeMY(slipOrder.created_at)}</div>
                  <div>物流：{slipOrder.courier_name || '-'}</div>
                  {slipOrder.tracking_number && (
                    <div className="font-mono font-bold text-slate-900">
                      {slipOrder.tracking_number}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-0.5">
                <div className="font-bold text-slate-900">
                  收件人：{slipOrder.shipping_snapshot?.recipient_name} ·{' '}
                  {slipOrder.shipping_snapshot?.phone}
                </div>
                <div className="text-slate-600">
                  {slipOrder.shipping_snapshot?.address_line_1}
                  {slipOrder.shipping_snapshot?.address_line_2
                    ? `, ${slipOrder.shipping_snapshot.address_line_2}`
                    : ''}
                  , {slipOrder.shipping_snapshot?.postcode} {slipOrder.shipping_snapshot?.city},{' '}
                  {slipOrder.shipping_snapshot?.state}, Malaysia
                </div>
              </div>

              <table className="w-full text-left border border-slate-200 rounded-xl overflow-hidden">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">商品 / 规格</th>
                    <th className="px-3 py-2 text-center">数量</th>
                    <th className="px-3 py-2 text-right">小计</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(slipOrder.order_items || []).map((it) => (
                    <tr key={it.id}>
                      <td className="px-3 py-2">
                        {it.product_name_snapshot}
                        {it.variant_label ? ` (${it.variant_label})` : ''}
                      </td>
                      <td className="px-3 py-2 text-center font-bold">{it.quantity}</td>
                      <td className="px-3 py-2 text-right">{formatMYR(it.line_total_myr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="text-right font-bold text-sm text-slate-900">
                订单合计：{formatMYR(slipOrder.total_myr)}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 print:hidden">
              <button
                type="button"
                onClick={() => setSlipOrder(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
              >
                <Printer className="w-3.5 h-3.5" /> 打印发货单
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

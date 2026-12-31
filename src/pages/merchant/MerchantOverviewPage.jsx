import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, ShoppingBag, AlertTriangle, Wallet, ArrowRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchMerchantDashboardStats } from '../../services/merchantService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatCard from '../../components/common/StatCard.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SellerBadge from '../../components/common/SellerBadge.jsx';

export default function MerchantOverviewPage() {
  const { merchantInfo } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!merchantInfo?.id) {
      setLoading(false);
      return;
    }
    setError('');
    fetchMerchantDashboardStats(merchantInfo.id)
      .then(setStats)
      .catch((err) => setError(err.message || '加载店铺经营统计失败'))
      .finally(() => setLoading(false));
  }, [merchantInfo?.id]);

  if (!merchantInfo) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
        未检测到您的商家店铺档案，请联系管理员核实。
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900">{merchantInfo.store_name}</h2>
            <SellerBadge value={merchantInfo.seller_badge} />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            店铺状态：<StatusBadge value={merchantInfo.status} type="account" /> · 仅展示本店数据
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="累计有效营收"
              value={formatMYR(stats?.totalRevenueMYR)}
              subtitle="不含已取消订单"
              icon={Wallet}
              accent="brand"
            />
            <StatCard
              title="待发货订单"
              value={`${stats?.pendingShipmentCount ?? 0} 笔`}
              subtitle={`累计订单 ${stats?.totalOrders ?? 0} 笔`}
              icon={ShoppingBag}
              accent="sky"
            />
            <StatCard
              title="在售商品数"
              value={`${stats?.activeProducts ?? 0} / ${stats?.totalProducts ?? 0}`}
              subtitle="已上架商品 / 总数"
              icon={Package}
              accent="emerald"
            />
            <StatCard
              title="低库存预警"
              value={`${stats?.lowStockCount ?? 0} 件`}
              subtitle="低于库存预警阈值"
              icon={AlertTriangle}
              accent="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">最新订单</h3>
                <Link
                  to="/merchant/orders"
                  className="text-xs font-semibold text-brand-600 inline-flex items-center gap-1"
                >
                  全部订单 <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {stats?.recentOrders?.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">暂无订单记录</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {stats?.recentOrders?.map((o) => (
                    <div key={o.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{o.order_number}</div>
                        <div className="text-slate-400 mt-0.5">{formatDateTimeMY(o.created_at)}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-slate-900">{formatMYR(o.total_myr)}</span>
                        <StatusBadge value={o.order_status} type="order" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">库存预警商品</h3>
                <Link
                  to="/merchant/inventory"
                  className="text-xs font-semibold text-brand-600 inline-flex items-center gap-1"
                >
                  库存管理 <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {stats?.lowStockProducts?.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">所有商品库存充足。</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {stats?.lowStockProducts?.slice(0, 6).map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 truncate pr-3">{p.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold shrink-0">
                        仅剩 {p.stock_qty} 件
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

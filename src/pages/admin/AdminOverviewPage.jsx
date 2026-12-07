import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Users, Store, ShoppingBag, Package, UserCheck } from 'lucide-react';
import { fetchAdminOverview } from '../../services/adminService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatCard from '../../components/common/StatCard.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAdminOverview()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">全平台运营总览</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            大马优品 MYYouPin 最高权限控制台 · 实时监控全站代理、商家、商品与交易
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/admin/agents/new"
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
          >
            + 创建代理管理员
          </Link>
          <Link
            to="/admin/merchants/new"
            className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
          >
            + 创建商家账号
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          title="全平台总交易额 (GMV)"
          value={formatMYR(data?.gmvMYR)}
          subtitle={`总订单 ${data?.orderCount ?? 0} 笔`}
          icon={Wallet}
          accent="brand"
        />
        <StatCard
          title="代理团队数量"
          value={`${data?.agentCount ?? 0} 个`}
          subtitle="区域代理管理员团队"
          icon={UserCheck}
          accent="purple"
        />
        <StatCard
          title="入驻商家总数"
          value={`${data?.merchantCount ?? 0} 家`}
          subtitle="含平台直营与代理旗下商家"
          icon={Store}
          accent="emerald"
        />
        <StatCard
          title="注册买家总数"
          value={`${data?.buyerCount ?? 0} 位`}
          subtitle="仅限 Buyer 公开注册"
          icon={Users}
          accent="sky"
        />
        <StatCard
          title="全平台商品数"
          value={`${data?.productCount ?? 0} 件`}
          subtitle="含全部上架及待审商品"
          icon={Package}
          accent="amber"
        />
        <StatCard
          title="累计平台订单"
          value={`${data?.orderCount ?? 0} 笔`}
          subtitle="实时订单流水"
          icon={ShoppingBag}
          accent="brand"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">最新全平台订单</h3>
          <Link to="/admin/orders" className="text-xs font-semibold text-brand-600">
            查看全部订单
          </Link>
        </div>
        {data?.recentOrders?.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">暂无订单流水</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {data?.recentOrders?.map((o) => (
              <div key={o.id} className="py-3 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900">{o.order_number}</span>
                  <span className="text-slate-400 ml-3">{formatDateTimeMY(o.created_at)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-brand-600">{formatMYR(o.total_myr)}</span>
                  <StatusBadge value={o.order_status} type="order" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ClipboardCheck,
  Headphones,
  Package,
  ShoppingBag,
  Store,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { fetchAdminOverview } from '../../services/adminService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatCard from '../../components/common/StatCard.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAdminOverview()
      .then(setData)
      .catch((err) => setError(err.message || '加载平台总览数据失败'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  const actionItems = [
    {
      label: '待核验转账凭证',
      count: data?.pendingPaymentProofsCount ?? 0,
      to: '/admin/finance?tab=payments',
    },
    {
      label: '待审核钱包充值',
      count: data?.pendingTopupsCount ?? 0,
      to: '/admin/finance?tab=topups',
    },
    {
      label: '待打款提现申请',
      count: data?.pendingWithdrawalsCount ?? 0,
      to: '/admin/finance?tab=withdrawals',
    },
    {
      label: '待平台审核订单',
      count: data?.pendingAuditOrdersCount ?? 0,
      to: '/admin/orders',
    },
    {
      label: '异常挂起 / 待退款订单',
      count: (data?.flaggedOrdersCount ?? 0) + (data?.refundPendingOrdersCount ?? 0),
      to: '/admin/orders',
    },
    {
      label: '待审核入驻商家',
      count: data?.pendingMerchantsCount ?? 0,
      to: '/admin/merchants',
    },
    {
      label: '待仲裁售后维权',
      count: data?.disputedAfterSalesCount ?? 0,
      to: '/admin/after-sales',
    },
    {
      label: '待处理在线客服',
      count: data?.openSupportCount ?? 0,
      to: '/admin/support',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">全平台运营总览</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            大马优品 MYYouPin 最高权限控制台 · 实时监控全站代理、商家、商品与订单审核
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
          >
            <ClipboardCheck className="w-4 h-4 text-brand-500" /> 订单审核中心
          </Link>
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

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {/* Actionable Audit & Risk Queue */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-brand-500" />
            待办审核与平台风控提醒
          </h3>
          <span className="text-[11px] text-slate-400">点击卡片直达处理页面</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {actionItems.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-brand-300 hover:bg-brand-50/30 transition flex flex-col justify-between gap-2"
            >
              <span className="text-xs text-slate-600 font-medium">{item.label}</span>
              <div className="flex items-baseline justify-between">
                <span
                  className={`text-2xl font-extrabold ${
                    item.count > 0 ? 'text-brand-600' : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
                <span className="text-[11px] font-semibold text-brand-600">前往处理 →</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          title="全平台总交易额 (GMV)"
          value={formatMYR(data?.gmvMYR)}
          subtitle={`今日 ${data?.todayOrderCount ?? 0} 单 (${formatMYR(data?.todayGmvMYR)}) · 共 ${data?.orderCount ?? 0} 笔`}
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
          subtitle={`待审核 ${data?.pendingMerchantsCount ?? 0} 家 · 含直营与代理商家`}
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
          title="全平台商品 / 评价"
          value={`${data?.productCount ?? 0} 件`}
          subtitle={`低库存 ${data?.lowStockProductsCount ?? 0} 件 · 评价 ${data?.reviewCount ?? 0} 条`}
          icon={Package}
          accent="amber"
        />
        <StatCard
          title="全站钱包总余额"
          value={formatMYR(data?.totalWalletBalanceMYR)}
          subtitle={`待审充值 ${data?.pendingTopupsCount ?? 0} 笔 · 客服待回 ${data?.openSupportCount ?? 0}`}
          icon={Headphones}
          accent="brand"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Orders */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-brand-500" />
              最新全平台订单
            </h3>
            <Link to="/admin/orders" className="text-xs font-semibold text-brand-600">
              进入订单审核中心 →
            </Link>
          </div>
          {data?.recentOrders?.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">暂无订单流水</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data?.recentOrders?.map((o) => (
                <div key={o.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {o.order_number}{' '}
                      <span className="font-normal text-slate-500">
                        · {o.merchants?.store_name || ''}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatDateTimeMY(o.created_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-brand-600">{formatMYR(o.total_myr)}</span>
                    <StatusBadge value={o.order_status} type="order" />
                    <StatusBadge
                      value={o.admin_audit_status || 'pending_review'}
                      type="audit"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Agent Team Performance */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-purple-600" />
              代理团队业绩排行
            </h3>
            <Link to="/admin/agents" className="text-xs font-semibold text-brand-600">
              管理全部代理 →
            </Link>
          </div>
          {!data?.teamStats?.length ? (
            <p className="text-xs text-slate-500 py-4">暂无代理团队数据</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.teamStats.map((t, idx) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {t.name}{' '}
                        <span className="font-mono text-[11px] font-normal text-slate-400">
                          ({t.code})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.region} · {t.merchantCount} 家商家 · {t.orderCount} 单
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-brand-600">{formatMYR(t.gmvMYR)}</div>
                    <StatusBadge value={t.status} type="account" />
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

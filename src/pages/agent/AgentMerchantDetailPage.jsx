import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamMerchantDetail } from '../../services/agentService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function AgentMerchantDetailPage() {
  const { id } = useParams();
  const { agentTeamInfo } = useAuth();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    fetchTeamMerchantDetail(agentTeamInfo.id, id)
      .then(setDetail)
      .catch((err) => setError(err.message || '加载商家详情失败'))
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id, id]);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  if (!detail?.merchant) {
    return (
      <EmptyState
        title="未找到该商家或无权访问"
        description="代理管理员仅可查看属于自身代理团队的商家详情。"
        action={
          <Link to="/agent/merchants" className="text-xs font-semibold text-brand-600">
            返回商家列表
          </Link>
        }
      />
    );
  }

  const { merchant, products, orders } = detail;
  const activeProductsCount = products.filter((p) => p.status === 'active').length;
  const validGmvMYR = orders
    .filter((o) => !['cancelled', 'refunded', 'pending'].includes(o.order_status))
    .reduce((s, o) => s + Number(o.total_myr || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/agent/merchants"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> 返回团队商家列表
        </Link>
        {merchant.slug && (
          <Link
            to={`/stores/${merchant.slug}`}
            target="_blank"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            访问前台店铺 <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card flex flex-wrap justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">{merchant.store_name}</h2>
            <StatusBadge value={merchant.status} type="account" />
          </div>
          <p className="text-xs text-slate-500">
            负责人：{merchant.profiles?.full_name} ({merchant.profiles?.email}) ·{' '}
            {[merchant.city, merchant.state].filter(Boolean).join(', ') || 'Malaysia'}
          </p>
          {merchant.ssm_registration_no && (
            <p className="text-xs text-slate-400">SSM: {merchant.ssm_registration_no}</p>
          )}
        </div>
        <div className="text-right text-xs text-slate-500 space-y-1">
          <div>
            有效成交额：<strong className="text-brand-600">{formatMYR(validGmvMYR)}</strong>
          </div>
          <div>
            在售 / 全部商品：{activeProductsCount} / {products.length} 件
          </div>
          <div>历史订单：{orders.length} 笔</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3">
          <h3 className="text-sm font-bold text-slate-900">店铺商品概览</h3>
          {products.length === 0 ? (
            <p className="text-xs text-slate-500">暂无商品</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {products.map((p) => (
                <div key={p.id} className="py-2.5 flex justify-between items-center">
                  <span className="font-medium text-slate-800 truncate pr-3">{p.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-brand-600">{formatMYR(p.price_myr)}</span>
                    <StatusBadge value={p.status} type="product" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3">
          <h3 className="text-sm font-bold text-slate-900">店铺订单概览</h3>
          {orders.length === 0 ? (
            <p className="text-xs text-slate-500">暂无订单</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {orders.map((o) => (
                <div key={o.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-slate-900">{o.order_number}</div>
                    <div className="text-slate-400">{formatDateTimeMY(o.created_at)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{formatMYR(o.total_myr)}</span>
                    <StatusBadge value={o.order_status} type="order" />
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

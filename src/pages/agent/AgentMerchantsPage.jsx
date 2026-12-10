import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Plus, Store, Trash2, Unlink, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  deleteTeamMerchant,
  fetchTeamMerchants,
  removeMerchantFromTeam,
  toggleScopedAccountStatus,
} from '../../services/agentService.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function AgentMerchantsPage() {
  const { agentTeamInfo } = useAuth();
  const [merchants, setMerchants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionTarget, setActionTarget] = useState(null);
  const [modalError, setModalError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await fetchTeamMerchants(agentTeamInfo.id);
      setMerchants(list);
    } catch (err) {
      setError(err.message || '加载团队商家失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agentTeamInfo?.id]);

  const handleToggleStatus = async (merchant) => {
    const nextStatus = merchant.status === 'active' ? 'suspended' : 'active';
    if (
      !window.confirm(
        `确定要${nextStatus === 'suspended' ? '停用' : '恢复启用'}团队商家「${merchant.store_name}」吗？`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setBusyId(merchant.id);
    try {
      await toggleScopedAccountStatus(merchant.owner_id, nextStatus);
      await load();
    } catch (err) {
      setError(err.message || '状态更新失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    setSubmitting(true);
    setModalError('');
    setNotice('');
    try {
      if (actionTarget.mode === 'unlink_team') {
        await removeMerchantFromTeam(actionTarget.merchant.id);
        setNotice(`已将商家“${actionTarget.merchant.store_name}”移出本团队（转为平台直营）。`);
      } else {
        await deleteTeamMerchant(actionTarget.merchant.id);
        setNotice(`已删除团队商家“${actionTarget.merchant.store_name}”及卖家账号。`);
      }
      setActionTarget(null);
      await load();
    } catch (err) {
      setModalError(err.message || '操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">团队商家管理</h2>
          <p className="text-xs text-slate-500">仅列出归属于您代理团队的商家，不可访问其他代理团队数据</p>
        </div>
        <Link
          to="/agent/merchants/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 创建新商家
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : merchants.length === 0 ? (
        <EmptyState
          icon={Store}
          title="本团队暂无商家"
          description="点击上方按钮为您的团队开通第一家商家。"
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">店铺名称</th>
                  <th className="px-4 py-3">负责人</th>
                  <th className="px-4 py-3">地区</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {merchants.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <Link
                        to={`/agent/merchants/${m.id}`}
                        className="font-bold text-slate-900 hover:text-brand-600"
                      >
                        {m.store_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{m.profiles?.full_name}</div>
                      <div className="text-[11px] text-slate-400">{m.profiles?.email}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {[m.city, m.state].filter(Boolean).join(', ') || 'Malaysia'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={m.status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <Link
                        to={`/agent/merchants/${m.id}`}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                      >
                        详情
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleToggleStatus(m)}
                        className={`px-2.5 py-1 rounded-lg font-semibold disabled:opacity-50 ${
                          m.status === 'active'
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {m.status === 'active' ? '停用' : '启用'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError('');
                          setActionTarget({ merchant: m, mode: 'unlink_team' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold"
                      >
                        <Unlink className="w-3 h-3" /> 移出团队
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError('');
                          setActionTarget({ merchant: m, mode: 'delete' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 font-semibold"
                      >
                        <Trash2 className="w-3 h-3" /> 删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {actionTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1 flex-1">
                <h3 className="text-base font-bold text-slate-900">
                  {actionTarget.mode === 'unlink_team' ? '确认将商家移出本团队' : '确认删除团队商家 / 卖家'}
                </h3>
                <p className="text-slate-500">
                  {actionTarget.mode === 'unlink_team'
                    ? `将「${actionTarget.merchant.store_name}」移出团队后，该店铺仍正常营业，但归属转为平台直营。`
                    : `即将永久删除本团队商家「${actionTarget.merchant.store_name}」、名下商品与卖家账号。若该商家已有历史订单记录，系统将拦截删除以保护账目（可改用“移出团队”）。`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {modalError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {modalError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmAction}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
              >
                {submitting
                  ? '处理中...'
                  : actionTarget.mode === 'unlink_team'
                  ? '确认移出团队'
                  : '确认永久删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Edit3, Plus, Search, Store, Trash2, Wallet, X } from 'lucide-react';
import {
  deleteAgentTeamAdmin,
  fetchAllAgentTeams,
  updateAgentTeamAdmin,
} from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import AdminWalletAdjustModal from '../../components/admin/AdminWalletAdjustModal.jsx';

export default function AgentAdminManagementPage() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [editingTeam, setEditingTeam] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    code: '',
    region: '',
    status: 'active',
    full_name: '',
    phone: '',
  });
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [modalError, setModalError] = useState('');
  const [walletTarget, setWalletTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [forceDeleteOrders, setForceDeleteOrders] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAllAgentTeams();
      setTeams(list);
    } catch (err) {
      setError(err.message || '加载代理团队列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        t.name,
        t.code,
        t.region,
        t.profiles?.full_name,
        t.profiles?.email,
        t.profiles?.phone,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [teams, search, statusFilter]);

  const handleToggle = async (team) => {
    const nextStatus = team.status === 'active' ? 'suspended' : 'active';
    if (
      nextStatus === 'suspended' &&
      !window.confirm(`确定停用代理团队“${team.name} (${team.code})”及其负责人账号吗？`)
    ) {
      return;
    }
    setError('');
    setNotice('');
    setTogglingId(team.id);
    try {
      await toggleScopedAccountStatus(team.agent_admin_id, nextStatus);
      setNotice(`已更新代理团队“${team.name}”状态。`);
      await load();
    } catch (err) {
      setError(err.message || '操作失败');
    } finally {
      setTogglingId(null);
    }
  };

  const openEditModal = (team) => {
    setEditingTeam(team);
    setEditForm({
      name: team.name || '',
      code: team.code || '',
      region: team.region || '',
      status: team.status || 'active',
      full_name: team.profiles?.full_name || '',
      phone: team.profiles?.phone || '',
    });
    setModalError('');
    setError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingTeam) return;
    setSaving(true);
    setModalError('');
    setError('');
    setNotice('');
    try {
      await updateAgentTeamAdmin(editingTeam.id, {
        ...editForm,
        agent_admin_id: editingTeam.agent_admin_id,
      });
      if (editingTeam.status !== editForm.status && ['active', 'suspended'].includes(editForm.status)) {
        await toggleScopedAccountStatus(editingTeam.agent_admin_id, editForm.status);
      }
      setEditingTeam(null);
      setNotice('代理团队与负责人资料已更新。');
      await load();
    } catch (err) {
      setModalError(err.message || '保存代理团队信息失败');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setModalError('');
    setError('');
    setNotice('');
    try {
      const res = await deleteAgentTeamAdmin(deleteTarget.id, { forceDeleteOrders });
      setNotice(
        `已删除代理团队“${deleteTarget.name} (${deleteTarget.code})”及代理账号` +
          (res?.unlinked_merchants > 0
            ? `，原旗下 ${res.unlinked_merchants} 家商家已转为平台直营。`
            : '。')
      );
      setDeleteTarget(null);
      setForceDeleteOrders(false);
      await load();
    } catch (err) {
      setModalError(err.message || '删除代理失败');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">代理管理员与团队管理</h2>
          <p className="text-xs text-slate-500">
            创建代理团队、编辑团队代码与负责区域、查看旗下商家与团队业绩、激活或停用代理账号
          </p>
        </div>
        <Link
          to="/admin/agents/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 创建代理管理员
        </Link>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-8 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索团队名称、编号、区域或代理管理员姓名/邮箱..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="md:col-span-4">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部团队状态 ({teams.length})</option>
            <option value="active">正常启用</option>
            <option value="pending">待审核</option>
            <option value="suspended">已停用</option>
          </select>
        </div>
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
      ) : filteredTeams.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          暂无匹配的代理团队
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">团队名称 / 编号</th>
                  <th className="px-4 py-3">负责区域</th>
                  <th className="px-4 py-3">代理管理员</th>
                  <th className="px-4 py-3">旗下商家与业绩</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTeams.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{t.code}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.region}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <div className="font-medium text-slate-800">{t.profiles?.full_name}</div>
                      <div className="text-[11px] text-slate-400">{t.profiles?.email}</div>
                      {t.profiles?.phone && (
                        <div className="text-[11px] text-slate-400">{t.profiles.phone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {t.activeMerchantCount} / {t.merchantCount} 家商家
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.orderCount} 笔订单 · <span className="font-bold text-brand-600">{formatMYR(t.gmvMYR)}</span>
                      </div>
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        可提收益 {formatMYR(t.wallet?.earnings_balance_myr)} · 充值钱包{' '}
                        {formatMYR(t.wallet?.balance_myr)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={t.status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setWalletTarget({
                              id: t.agent_admin_id,
                              full_name: t.profiles?.full_name,
                              email: t.profiles?.email,
                              phone: t.profiles?.phone,
                              role: 'agent_admin',
                              store_name: `${t.name} (${t.code})`,
                              wallet: t.wallet,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 font-semibold"
                        >
                          <Wallet className="w-3.5 h-3.5" /> 佣金/调账
                        </button>
                        <Link
                          to={`/admin/merchants?team=${t.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                        >
                          <Store className="w-3.5 h-3.5" /> 旗下商家
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> 编辑
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === t.id}
                          onClick={() => handleToggle(t)}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${
                            t.status === 'active'
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {t.status === 'active' ? '停用' : '激活'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(t);
                            setForceDeleteOrders(false);
                            setModalError('');
                            setError('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Agent Team Modal */}
      {editingTeam && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">编辑代理团队与负责人</h3>
              <button
                type="button"
                onClick={() => setEditingTeam(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">团队名称 *</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">团队编号 *</label>
                <input
                  type="text"
                  required
                  value={editForm.code}
                  onChange={(e) => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">负责区域 *</label>
                <input
                  type="text"
                  required
                  value={editForm.region}
                  onChange={(e) => setEditForm({ ...editForm, region: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">团队状态</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="active">正常启用</option>
                  <option value="pending">待审核</option>
                  <option value="suspended">已停用</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">负责人姓名 *</label>
                <input
                  type="text"
                  required
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">负责人电话</label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingTeam(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存修改'}
              </button>
            </div>
          </form>
        </div>
      )}

      {walletTarget && (
        <AdminWalletAdjustModal
          targetUser={walletTarget}
          onClose={() => setWalletTarget(null)}
          onSuccess={async () => {
            setNotice('代理管理员钱包调整成功。');
            await load();
          }}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1 flex-1">
                <h3 className="text-base font-bold text-slate-900">确认删除代理团队与代理账号</h3>
                <p className="text-slate-500">
                  即将永久删除代理团队 <strong>{deleteTarget.name} ({deleteTarget.code})</strong> 及负责人账号{' '}
                  <strong>{deleteTarget.profiles?.email || deleteTarget.profiles?.full_name}</strong>。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {modalError}
              </div>
            )}

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-slate-600">
              <div>· 原旗下商家数量：<strong>{deleteTarget.merchantCount} 家</strong>（删除后将自动转为「平台直营」，不会误删商家商品与订单）</div>
              <div>· 团队累计关联订单：<strong>{deleteTarget.orderCount} 笔</strong></div>
              <div>· 代理钱包当前余额：<strong>{formatMYR(deleteTarget.wallet?.balance_myr)}</strong></div>
            </div>

            <label className="flex items-start gap-2 p-3 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={forceDeleteOrders}
                onChange={(e) => setForceDeleteOrders(e.target.checked)}
                className="mt-0.5 rounded text-rose-600"
              />
              <span>若该代理负责人自身账号存在测试买家下单记录，一并强制清理后删除（不可恢复）</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? '正在删除...' : '确认永久删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

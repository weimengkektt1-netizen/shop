import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Edit3, ExternalLink, Plus, Search, ShoppingCart, Trash2, Wallet, X } from 'lucide-react';
import {
  deleteMerchantAdmin,
  fetchAllAgentTeams,
  fetchAllMerchants,
  updateMerchantAdmin,
  updateMerchantSellerBadgeAdmin,
  updateProfileBasicAdmin,
} from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import { MALAYSIA_STATES, SELLER_BADGES, SELLER_BADGE_LABELS } from '../../lib/constants.js';
import { formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SellerBadge, { normalizeSellerBadge } from '../../components/common/SellerBadge.jsx';
import AdminWalletAdjustModal from '../../components/admin/AdminWalletAdjustModal.jsx';

export default function AdminMerchantsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTeam = searchParams.get('team') || 'all';

  const [merchants, setMerchants] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [badgeFilter, setBadgeFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState(initialTeam);

  const [editingMerchant, setEditingMerchant] = useState(null);
  const [editForm, setEditForm] = useState({
    store_name: '',
    ssm_registration_no: '',
    state: 'W.P. Kuala Lumpur',
    city: '',
    description: '',
    status: 'active',
    seller_badge: SELLER_BADGES.STANDARD,
    agent_team_id: '',
    owner_name: '',
    owner_phone: '',
  });
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [updatingBadgeId, setUpdatingBadgeId] = useState(null);
  const [modalError, setModalError] = useState('');
  const [walletTarget, setWalletTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [forceDeleteOrders, setForceDeleteOrders] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [mList, tList] = await Promise.all([fetchAllMerchants(), fetchAllAgentTeams()]);
      setMerchants(mList);
      setTeams(tList);
    } catch (err) {
      setError(err.message || '加载商家列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const paramTeam = searchParams.get('team') || 'all';
    if (paramTeam !== teamFilter) {
      setTeamFilter(paramTeam);
    }
  }, [searchParams]);

  const filteredMerchants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return merchants.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (badgeFilter !== 'all' && normalizeSellerBadge(m.seller_badge) !== badgeFilter) {
        return false;
      }
      if (teamFilter === 'direct' && m.agent_team_id) return false;
      if (teamFilter !== 'all' && teamFilter !== 'direct' && m.agent_team_id !== teamFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        m.store_name,
        m.ssm_registration_no,
        m.city,
        m.state,
        m.profiles?.full_name,
        m.profiles?.email,
        m.profiles?.phone,
        m.agent_teams?.name,
        m.agent_teams?.code,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [merchants, statusFilter, badgeFilter, teamFilter, search]);

  const handleQuickBadgeChange = async (merchant, nextBadge) => {
    const normalized = normalizeSellerBadge(nextBadge);
    if (normalizeSellerBadge(merchant.seller_badge) === normalized) return;
    setError('');
    setNotice('');
    setUpdatingBadgeId(merchant.id);
    try {
      await updateMerchantSellerBadgeAdmin(merchant.id, normalized);
      setMerchants((prev) =>
        prev.map((row) => (row.id === merchant.id ? { ...row, seller_badge: normalized } : row))
      );
      setNotice(`已将商家“${merchant.store_name}”标签更新为「${SELLER_BADGE_LABELS[normalized]}」。`);
    } catch (err) {
      setError(err.message || '更新卖家标签失败');
    } finally {
      setUpdatingBadgeId(null);
    }
  };

  const handleToggle = async (merchant) => {
    const nextStatus = merchant.status === 'active' ? 'suspended' : 'active';
    if (
      nextStatus === 'suspended' &&
      !window.confirm(`确定停用商家店铺“${merchant.store_name}”及其卖家登录权限吗？`)
    ) {
      return;
    }
    setError('');
    setNotice('');
    setTogglingId(merchant.id);
    try {
      await toggleScopedAccountStatus(merchant.owner_id, nextStatus);
      setNotice(`已更新店铺“${merchant.store_name}”状态。`);
      await load();
    } catch (err) {
      setError(err.message || '操作失败');
    } finally {
      setTogglingId(null);
    }
  };

  const openEditModal = (m) => {
    setEditingMerchant(m);
    setEditForm({
      store_name: m.store_name || '',
      ssm_registration_no: m.ssm_registration_no || '',
      state: m.state || 'W.P. Kuala Lumpur',
      city: m.city || '',
      description: m.description || '',
      status: m.status || 'active',
      seller_badge: normalizeSellerBadge(m.seller_badge),
      agent_team_id: m.agent_team_id || '',
      owner_name: m.profiles?.full_name || '',
      owner_phone: m.profiles?.phone || '',
    });
    setModalError('');
    setError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingMerchant) return;
    setSaving(true);
    setModalError('');
    setError('');
    setNotice('');
    try {
      await updateMerchantAdmin(editingMerchant.id, {
        ...editForm,
        owner_id: editingMerchant.owner_id,
        agent_team_id: editForm.agent_team_id || null,
      });
      if (editingMerchant.owner_id) {
        await updateProfileBasicAdmin(editingMerchant.owner_id, {
          full_name: editForm.owner_name,
          phone: editForm.owner_phone,
        });
      }
      setEditingMerchant(null);
      setNotice(`商家“${editForm.store_name}”资料与归属团队已更新。`);
      await load();
    } catch (err) {
      setModalError(err.message || '保存商家信息失败');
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
      const res = await deleteMerchantAdmin(deleteTarget.id, { forceDeleteOrders });
      setNotice(
        `已彻底删除商家“${deleteTarget.store_name}”及其全部商品与卖家账号` +
          (res?.deleted_orders > 0 ? `（同时清理 ${res.deleted_orders} 笔关联订单）。` : '。')
      );
      setDeleteTarget(null);
      setForceDeleteOrders(false);
      await load();
    } catch (err) {
      setModalError(err.message || '删除商家失败');
    } finally {
      setDeleting(false);
    }
  };

  const handleTeamFilterChange = (val) => {
    setTeamFilter(val);
    if (val === 'all') {
      searchParams.delete('team');
    } else {
      searchParams.set('team', val);
    }
    setSearchParams(searchParams, { replace: true });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台商家管理与审核</h2>
          <p className="text-xs text-slate-500">
            审核新入驻商家、编辑店铺与 SSM 资料、重新分配所属代理团队或平台直营、停用/激活账号
          </p>
        </div>
        <Link
          to="/admin/merchants/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 创建商家账号
        </Link>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索店铺名称、SSM、负责人邮箱/姓名、城市或团队..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部状态 ({merchants.length})</option>
            <option value="active">正常运营</option>
            <option value="pending">待审核</option>
            <option value="suspended">已停用</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <select
            value={badgeFilter}
            onChange={(e) => setBadgeFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部卖家标签</option>
            <option value={SELLER_BADGES.VERIFIED}>认证卖家</option>
            <option value={SELLER_BADGES.STANDARD}>普通卖家</option>
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={teamFilter}
            onChange={(e) => handleTeamFilterChange(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部代理归属</option>
            <option value="direct">平台直营商家</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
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
      ) : filteredMerchants.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          暂无匹配的商家记录
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">店铺名称 / SSM</th>
                  <th className="px-4 py-3">卖家标签</th>
                  <th className="px-4 py-3">负责人</th>
                  <th className="px-4 py-3">归属团队</th>
                  <th className="px-4 py-3">地区</th>
                  <th className="px-4 py-3">钱包余额</th>
                  <th className="px-4 py-3">经营数据</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMerchants.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <span>{m.store_name}</span>
                        <Link
                          to={`/stores/${m.slug}`}
                          target="_blank"
                          title="查看前台店铺"
                          className="text-slate-400 hover:text-brand-600"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        SSM: {m.ssm_registration_no || '未填写'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <SellerBadge value={m.seller_badge} size="xs" />
                        <select
                          aria-label={`编辑 ${m.store_name} 卖家标签`}
                          disabled={updatingBadgeId === m.id}
                          value={normalizeSellerBadge(m.seller_badge)}
                          onChange={(e) => handleQuickBadgeChange(m, e.target.value)}
                          className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 font-medium focus:outline-none focus:border-brand-500 disabled:opacity-50"
                        >
                          <option value={SELLER_BADGES.STANDARD}>普通卖家</option>
                          <option value={SELLER_BADGES.VERIFIED}>认证卖家</option>
                        </select>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div className="font-medium text-slate-800">{m.profiles?.full_name}</div>
                      <div className="text-[11px] text-slate-400">{m.profiles?.email}</div>
                      {m.profiles?.phone && (
                        <div className="text-[11px] text-slate-400">{m.profiles.phone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {m.agent_teams ? (
                        <span className="inline-flex px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-medium">
                          {m.agent_teams.name} ({m.agent_teams.code})
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-medium">
                          平台直营
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {m.city}, {m.state}
                    </td>
                    <td className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-slate-600">
                        进货：<strong className="text-brand-600">{formatMYR(m.wallet?.balance_myr)}</strong>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        收益：<strong className="text-emerald-700">{formatMYR(m.wallet?.earnings_balance_myr)}</strong>
                      </div>
                      {Number(m.wallet?.earnings_frozen_myr || m.wallet?.frozen_myr || 0) > 0 && (
                        <div className="text-[10px] text-amber-600">
                          冻结 {formatMYR(Number(m.wallet?.earnings_frozen_myr || 0) + Number(m.wallet?.frozen_myr || 0))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {m.activeProductCount} / {m.productCount} 件上架商品
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {m.orderCount} 单 · <span className="font-bold text-brand-600">{formatMYR(m.gmvMYR)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={m.status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {m.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleToggle(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> 审核通过
                          </button>
                        )}
                        {m.status === 'active' && (
                          <Link
                            to={`/sourcing?merchantId=${encodeURIComponent(m.id)}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold"
                            title="以网站总管理身份代该商家从选品库进货"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" /> 代进货
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setWalletTarget({
                              id: m.owner_id,
                              full_name: m.profiles?.full_name,
                              email: m.profiles?.email,
                              phone: m.profiles?.phone,
                              role: 'merchant',
                              store_name: m.store_name,
                              wallet: m.wallet,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 font-semibold"
                        >
                          <Wallet className="w-3.5 h-3.5" /> 调账
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> 编辑 / 调配
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === m.id}
                          onClick={() => handleToggle(m)}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${
                            m.status === 'active'
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {m.status === 'active' ? '停用' : '激活'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(m);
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

      {/* Edit Merchant Modal */}
      {editingMerchant && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                编辑商家信息与代理团队归属 · {editingMerchant.store_name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMerchant(null)}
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
                <label className="block font-semibold text-slate-700 mb-1">店铺名称 *</label>
                <input
                  type="text"
                  required
                  value={editForm.store_name}
                  onChange={(e) => setEditForm({ ...editForm, store_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SSM 注册号</label>
                <input
                  type="text"
                  value={editForm.ssm_registration_no}
                  onChange={(e) =>
                    setEditForm({ ...editForm, ssm_registration_no: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">归属代理团队</label>
                <select
                  value={editForm.agent_team_id}
                  onChange={(e) => setEditForm({ ...editForm, agent_team_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">平台直营（无代理团队）</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">店铺运营状态</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="active">正常运营</option>
                  <option value="pending">待审核</option>
                  <option value="suspended">已停用</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">卖家标签（同步显示在卖家账号）</label>
                <select
                  value={editForm.seller_badge}
                  onChange={(e) => setEditForm({ ...editForm, seller_badge: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value={SELLER_BADGES.STANDARD}>普通卖家</option>
                  <option value={SELLER_BADGES.VERIFIED}>认证卖家</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">所在州属</label>
                <select
                  value={editForm.state}
                  onChange={(e) => setEditForm({ ...editForm, state: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  {MALAYSIA_STATES.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">所在城市 *</label>
                <input
                  type="text"
                  required
                  value={editForm.city}
                  onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">负责人姓名 *</label>
                <input
                  type="text"
                  required
                  value={editForm.owner_name}
                  onChange={(e) => setEditForm({ ...editForm, owner_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">负责人手机</label>
                <input
                  type="text"
                  value={editForm.owner_phone}
                  onChange={(e) => setEditForm({ ...editForm, owner_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">店铺简介</label>
              <textarea
                rows={2}
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingMerchant(null)}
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
            setNotice('商家资金钱包调整成功。');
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
                <h3 className="text-base font-bold text-slate-900">确认永久删除商家 / 卖家</h3>
                <p className="text-slate-500">
                  即将永久移除店铺 <strong>{deleteTarget.store_name}</strong>、旗下{' '}
                  <strong>{deleteTarget.productCount} 件商品</strong> 及卖家登录账号{' '}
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
              <div>· 关联订单总数：<strong>{deleteTarget.orderCount} 笔</strong>（GMV {formatMYR(deleteTarget.gmvMYR)}）</div>
              <div>· 商家钱包余额：<strong>{formatMYR(deleteTarget.wallet?.balance_myr)}</strong></div>
              <div>· 该操作不可逆，删除后邮箱可重新用于新账号开户。</div>
            </div>

            {deleteTarget.orderCount > 0 ? (
              <label className="flex items-start gap-2 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceDeleteOrders}
                  onChange={(e) => setForceDeleteOrders(e.target.checked)}
                  className="mt-0.5 rounded text-rose-600"
                />
                <span>
                  该店铺存在 <strong>{deleteTarget.orderCount} 笔历史订单</strong>，勾选此项确认同时永久清理其历史订单、售后与财务流水记录（不可恢复）。
                </span>
              </label>
            ) : (
              <label className="flex items-start gap-2 p-3 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceDeleteOrders}
                  onChange={(e) => setForceDeleteOrders(e.target.checked)}
                  className="mt-0.5 rounded text-rose-600"
                />
                <span>若存在关联已取消订单或店主本人测试下单记录，一并强制清理</span>
              </label>
            )}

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
                disabled={deleting || (deleteTarget.orderCount > 0 && !forceDeleteOrders)}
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

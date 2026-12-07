import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Edit3, Search, X } from 'lucide-react';
import {
  fetchAllBuyers,
  fetchBuyerOrdersAdmin,
  updateProfileBasicAdmin,
} from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function AdminBuyersPage() {
  const [buyers, setBuyers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [ordersModalBuyer, setOrdersModalBuyer] = useState(null);
  const [buyerOrders, setBuyerOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [editingBuyer, setEditingBuyer] = useState(null);
  const [editForm, setEditForm] = useState({ full_name: '', phone: '' });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAllBuyers();
      setBuyers(list);
    } catch (err) {
      setError(err.message || '加载买家列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredBuyers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return buyers.filter((b) => {
      if (statusFilter !== 'all' && b.account_status !== statusFilter) return false;
      if (!q) return true;
      const hay = [b.full_name, b.email, b.phone].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [buyers, statusFilter, search]);

  const handleToggle = async (buyer) => {
    setError('');
    setNotice('');
    const nextStatus = buyer.account_status === 'active' ? 'suspended' : 'active';
    try {
      await toggleScopedAccountStatus(buyer.id, nextStatus);
      setNotice(`已更新买家 ${buyer.full_name || buyer.email} 状态。`);
      await load();
    } catch (err) {
      setError(err.message || '操作失败');
    }
  };

  const openBuyerOrders = async (buyer) => {
    setOrdersModalBuyer(buyer);
    setBuyerOrders([]);
    setLoadingOrders(true);
    try {
      const list = await fetchBuyerOrdersAdmin(buyer.id);
      setBuyerOrders(list);
    } finally {
      setLoadingOrders(false);
    }
  };

  const openEditModal = (buyer) => {
    setEditingBuyer(buyer);
    setEditForm({
      full_name: buyer.full_name || '',
      phone: buyer.phone || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingBuyer) return;
    setSaving(true);
    setError('');
    try {
      await updateProfileBasicAdmin(editingBuyer.id, editForm);
      setEditingBuyer(null);
      setNotice('买家基本资料已更新。');
      await load();
    } catch (err) {
      setError(err.message || '保存买家资料失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">全平台买家管理</h2>
        <p className="text-xs text-slate-500">
          检索平台注册买家、查看消费统计与历史订单明细、修改基本资料及停用异常账号
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-8 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索买家姓名、邮箱或手机号码..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="md:col-span-4">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">全部账号状态 ({buyers.length})</option>
            <option value="active">正常启用</option>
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
      ) : filteredBuyers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          暂无匹配的买家记录
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">买家姓名</th>
                  <th className="px-4 py-3">邮箱 / 手机号码</th>
                  <th className="px-4 py-3">历史消费</th>
                  <th className="px-4 py-3">注册时间</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBuyers.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {b.full_name || '未命名买家'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{b.email}</div>
                      <div className="text-[11px] text-slate-400">{b.phone || '-'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{b.orderCount} 笔订单</div>
                      <div className="text-[11px] font-bold text-brand-600">
                        累计 {formatMYR(b.totalSpentMYR)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTimeMY(b.created_at)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={b.account_status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openBuyerOrders(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                        >
                          <ClipboardList className="w-3.5 h-3.5" /> 订单记录
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> 编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggle(b)}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                            b.account_status === 'active'
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {b.account_status === 'active' ? '停用' : '启用'}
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

      {/* Buyer Orders Modal */}
      {ordersModalBuyer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  买家订单明细 · {ordersModalBuyer.full_name}
                </h3>
                <p className="text-slate-500 mt-0.5">{ordersModalBuyer.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setOrdersModalBuyer(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingOrders ? (
              <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
            ) : buyerOrders.length === 0 ? (
              <div className="p-8 text-center text-slate-500">该买家暂无下单记录</div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {buyerOrders.map((o) => (
                  <div key={o.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{o.order_number}</div>
                      <div className="text-slate-500">
                        {o.merchants?.store_name} · {formatDateTimeMY(o.created_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-brand-600">{formatMYR(o.total_myr)}</span>
                      <StatusBadge value={o.order_status} type="order" />
                      <StatusBadge value={o.admin_audit_status || 'pending_review'} type="audit" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Buyer Modal */}
      {editingBuyer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">编辑买家基本资料</h3>
              <button
                type="button"
                onClick={() => setEditingBuyer(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">买家姓名 *</label>
              <input
                type="text"
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">手机号码</label>
              <input
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingBuyer(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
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
    </div>
  );
}

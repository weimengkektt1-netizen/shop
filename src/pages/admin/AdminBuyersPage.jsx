import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Copy, Edit3, MapPin, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserPlus, Users, Wallet, X } from 'lucide-react';
import {
  createBuyersAdmin,
  deleteBuyerAddressAdmin,
  fetchAllBuyers,
  fetchBuyerAddressesAdmin,
  fetchBuyerLoginLogsAdmin,
  fetchBuyerLoyaltyAccountAdmin,
  fetchBuyerOrdersAdmin,
  saveBuyerAddressAdmin,
  updateProfileBasicAdmin,
} from '../../services/adminService.js';
import { toggleScopedAccountStatus } from '../../services/agentService.js';
import {
  DEFAULT_BUYER_PASSWORD,
  buildBatchBuyerAccounts,
  generateChineseName,
  generateMalaysianPhone,
} from '../../lib/chineseNames.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import AdminWalletAdjustModal from '../../components/admin/AdminWalletAdjustModal.jsx';

const EMPTY_ADDRESS_FORM = {
  id: null,
  recipient_name: '',
  phone: '',
  address_line_1: '',
  address_line_2: '',
  postcode: '',
  city: '',
  state: '',
  is_default: false,
};

export default function AdminBuyersPage() {
  const [buyers, setBuyers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [ordersModalBuyer, setOrdersModalBuyer] = useState(null);
  const [buyerOrders, setBuyerOrders] = useState([]);
  const [buyerAddresses, setBuyerAddresses] = useState([]);
  const [buyerLoginLogs, setBuyerLoginLogs] = useState([]);
  const [buyerLoyalty, setBuyerLoyalty] = useState(null);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS_FORM);
  const [savingAddress, setSavingAddress] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [modalError, setModalError] = useState('');
  const [togglingId, setTogglingId] = useState(null);

  const [editingBuyer, setEditingBuyer] = useState(null);
  const [editForm, setEditForm] = useState({
    full_name: '',
    phone: '',
    avatar_url: '',
    account_status: 'active',
  });
  const [saving, setSaving] = useState(false);

  const [walletTarget, setWalletTarget] = useState(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createMode, setCreateMode] = useState('batch');
  const [batchCount, setBatchCount] = useState(10);
  const [batchPrefix, setBatchPrefix] = useState('buyer');
  const [batchDomain, setBatchDomain] = useState('myyoupin-buyer.com');
  const [batchPassword, setBatchPassword] = useState(DEFAULT_BUYER_PASSWORD);
  const [batchPreview, setBatchPreview] = useState(() =>
    buildBatchBuyerAccounts({ count: 10, password: DEFAULT_BUYER_PASSWORD })
  );
  const [singleForm, setSingleForm] = useState(() => ({
    full_name: generateChineseName(),
    email: '',
    phone: generateMalaysianPhone(),
    password: DEFAULT_BUYER_PASSWORD,
  }));
  const [creatingBuyers, setCreatingBuyers] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createResult, setCreateResult] = useState(null);
  const [copiedAccounts, setCopiedAccounts] = useState(false);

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
    const nextStatus = buyer.account_status === 'active' ? 'suspended' : 'active';
    if (
      nextStatus === 'suspended' &&
      !window.confirm(`确定停用买家账号“${buyer.full_name || buyer.email}”吗？`)
    ) {
      return;
    }
    setError('');
    setNotice('');
    setTogglingId(buyer.id);
    try {
      await toggleScopedAccountStatus(buyer.id, nextStatus);
      setNotice(`已更新买家 ${buyer.full_name || buyer.email} 状态。`);
      await load();
    } catch (err) {
      setError(err.message || '操作失败');
    } finally {
      setTogglingId(null);
    }
  };

  const openBuyerOrders = async (buyer) => {
    setOrdersModalBuyer(buyer);
    setBuyerOrders([]);
    setBuyerAddresses([]);
    setBuyerLoginLogs([]);
    setBuyerLoyalty(null);
    setModalError('');
    setAddressFormOpen(false);
    setAddressForm(EMPTY_ADDRESS_FORM);
    setLoadingOrders(true);
    try {
      const [ordersList, addrList, logsList, loyaltyAcc] = await Promise.all([
        fetchBuyerOrdersAdmin(buyer.id),
        fetchBuyerAddressesAdmin(buyer.id),
        fetchBuyerLoginLogsAdmin(buyer.id, 15).catch(() => []),
        fetchBuyerLoyaltyAccountAdmin(buyer.id).catch(() => null),
      ]);
      setBuyerOrders(ordersList);
      setBuyerAddresses(addrList);
      setBuyerLoginLogs(logsList);
      setBuyerLoyalty(loyaltyAcc);
    } catch (err) {
      setModalError(err.message || '加载买家档案与订单失败');
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (!ordersModalBuyer) return;
    setSavingAddress(true);
    setModalError('');
    setError('');
    try {
      await saveBuyerAddressAdmin(ordersModalBuyer.id, addressForm);
      const addrList = await fetchBuyerAddressesAdmin(ordersModalBuyer.id);
      setBuyerAddresses(addrList);
      setAddressFormOpen(false);
      setAddressForm(EMPTY_ADDRESS_FORM);
      setNotice('买家收货地址已更新。');
    } catch (err) {
      setModalError(err.message || '保存收货地址失败');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (addrId) => {
    if (!ordersModalBuyer || !window.confirm('确定删除该条买家收货地址吗？')) return;
    setModalError('');
    setError('');
    try {
      await deleteBuyerAddressAdmin(addrId);
      const addrList = await fetchBuyerAddressesAdmin(ordersModalBuyer.id);
      setBuyerAddresses(addrList);
      setNotice('已删除该收货地址。');
    } catch (err) {
      setModalError(err.message || '删除收货地址失败');
    }
  };

  const openEditModal = (buyer) => {
    setEditingBuyer(buyer);
    setModalError('');
    setEditForm({
      full_name: buyer.full_name || '',
      phone: buyer.phone || '',
      avatar_url: buyer.avatar_url || '',
      account_status: buyer.account_status || 'active',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingBuyer) return;
    setSaving(true);
    setModalError('');
    setError('');
    try {
      await updateProfileBasicAdmin(editingBuyer.id, {
        full_name: editForm.full_name,
        phone: editForm.phone,
        avatar_url: editForm.avatar_url,
      });
      if (
        editForm.account_status !== editingBuyer.account_status &&
        ['active', 'suspended'].includes(editForm.account_status)
      ) {
        await toggleScopedAccountStatus(editingBuyer.id, editForm.account_status);
      }
      setEditingBuyer(null);
      setNotice('买家信息与账号状态已更新。');
      await load();
    } catch (err) {
      setModalError(err.message || '保存买家资料失败');
    } finally {
      setSaving(false);
    }
  };

  const openCreateModal = (mode = 'batch') => {
    setCreateMode(mode);
    setCreateError('');
    setCreateResult(null);
    setCopiedAccounts(false);
    setBatchPreview(
      buildBatchBuyerAccounts({
        count: batchCount,
        emailPrefix: batchPrefix,
        emailDomain: batchDomain,
        password: batchPassword || DEFAULT_BUYER_PASSWORD,
      })
    );
    setSingleForm({
      full_name: generateChineseName(),
      email: '',
      phone: generateMalaysianPhone(),
      password: DEFAULT_BUYER_PASSWORD,
    });
    setCreateModalOpen(true);
  };

  const regenerateBatchPreview = (nextCount = batchCount, nextPrefix = batchPrefix, nextDomain = batchDomain, nextPassword = batchPassword) => {
    setBatchPreview(
      buildBatchBuyerAccounts({
        count: nextCount,
        emailPrefix: nextPrefix,
        emailDomain: nextDomain,
        password: nextPassword || DEFAULT_BUYER_PASSWORD,
      })
    );
  };

  const handleCreateBuyers = async (e) => {
    e.preventDefault();
    setCreateError('');
    setCreateResult(null);
    setCopiedAccounts(false);

    const payload =
      createMode === 'batch'
        ? batchPreview
        : [
            {
              full_name: singleForm.full_name.trim(),
              email: singleForm.email.trim().toLowerCase(),
              phone: singleForm.phone.trim(),
              password: singleForm.password || DEFAULT_BUYER_PASSWORD,
            },
          ];

    if (payload.length === 0) {
      setCreateError('请先生成或填写至少 1 个买家账号。');
      return;
    }
    if (payload.some((b) => !b.full_name || !b.email || (b.password || '').length < 8)) {
      setCreateError('每个买家都必须填写华人姓名、有效邮箱和至少 8 位密码。');
      return;
    }

    setCreatingBuyers(true);
    try {
      const res = await createBuyersAdmin(payload);
      setCreateResult(res);
      const createdCount = res?.created?.length || 0;
      if (createdCount > 0) {
        setNotice(`已成功创建 ${createdCount} 个买家账号（默认密码 ${payload[0].password}）。`);
        await load();
      }
    } catch (err) {
      setCreateError(err.message || '创建买家账号失败');
    } finally {
      setCreatingBuyers(false);
    }
  };

  const handleCopyCreatedAccounts = async () => {
    if (!createResult?.created?.length) return;
    const text = createResult.created
      .map((c) => `${c.full_name}\t${c.email}\t${c.phone || '-'}\t${c.password}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAccounts(true);
      setTimeout(() => setCopiedAccounts(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">全平台买家管理</h2>
          <p className="text-xs text-slate-500">
            全面管理买家资料（姓名、电话、状态）、创建/批量生成华人买家账号、直接为买家钱包充值或扣款
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateModal('single')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
          >
            <UserPlus className="w-4 h-4" />
            创建单个买家
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('batch')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition"
          >
            <Users className="w-4 h-4" />
            批量生成买家账号
          </button>
        </div>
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
                  <th className="px-4 py-3">邮箱 / 手机</th>
                  <th className="px-4 py-3">钱包余额</th>
                  <th className="px-4 py-3">历史消费</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBuyers.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {b.full_name || '未命名买家'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        注册：{formatDateTimeMY(b.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{b.email}</div>
                      <div className="text-[11px] text-slate-400">{b.phone || '-'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-extrabold text-brand-600">
                        {formatMYR(b.wallet?.balance_myr)}
                      </div>
                      {Number(b.wallet?.frozen_myr || 0) > 0 && (
                        <div className="text-[11px] text-amber-600">
                          冻结 {formatMYR(b.wallet?.frozen_myr)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{b.orderCount} 笔订单</div>
                      <div className="text-[11px] text-slate-500">
                        累计 {formatMYR(b.totalSpentMYR)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={b.account_status} type="account" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWalletTarget(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 font-semibold"
                        >
                          <Wallet className="w-3.5 h-3.5" /> 资金调账
                        </button>
                        <button
                          type="button"
                          onClick={() => openBuyerOrders(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                        >
                          <ClipboardList className="w-3.5 h-3.5" /> 档案/订单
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
                          disabled={togglingId === b.id}
                          onClick={() => handleToggle(b)}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${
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

      {/* Buyer Orders & Addresses Modal */}
      {ordersModalBuyer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  买家档案 · {ordersModalBuyer.full_name}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {ordersModalBuyer.email} · 可用余额{' '}
                  <strong className="text-brand-600">
                    {formatMYR(ordersModalBuyer.wallet?.balance_myr)}
                  </strong>
                  {buyerLoyalty && (
                    <>
                      {' '}· 会员等级{' '}
                      <strong className="text-amber-700 uppercase">{buyerLoyalty.tier || 'standard'}</strong>
                      {' '}（{Number(buyerLoyalty.points_balance || 0)} 积分）
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrdersModalBuyer(null)}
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

            {loadingOrders ? (
              <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-brand-500" />
                      已保存收货地址（{buyerAddresses.length}）
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAddressForm({
                          ...EMPTY_ADDRESS_FORM,
                          recipient_name: ordersModalBuyer.full_name || '',
                          phone: ordersModalBuyer.phone || '',
                        });
                        setAddressFormOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" /> {addressFormOpen ? '收起表单' : '新增地址'}
                    </button>
                  </div>

                  {addressFormOpen && (
                    <form
                      onSubmit={handleSaveAddress}
                      className="p-3.5 rounded-2xl border border-brand-200 bg-brand-50/30 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                    >
                      <input
                        type="text"
                        name="recipient_name"
                        autoComplete="name"
                        required
                        placeholder="收件人姓名 *"
                        value={addressForm.recipient_name}
                        onChange={(e) =>
                          setAddressForm((prev) => ({ ...prev, recipient_name: e.target.value }))
                        }
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                      <input
                        type="tel"
                        name="phone"
                        autoComplete="tel"
                        inputMode="tel"
                        required
                        placeholder="联系电话 *"
                        value={addressForm.phone}
                        onChange={(e) =>
                          setAddressForm((prev) => ({ ...prev, phone: e.target.value }))
                        }
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                      <input
                        type="text"
                        name="address_line_1"
                        autoComplete="address-line1"
                        required
                        placeholder="详细地址 1 *"
                        value={addressForm.address_line_1}
                        onChange={(e) =>
                          setAddressForm((prev) => ({ ...prev, address_line_1: e.target.value }))
                        }
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                      <input
                        type="text"
                        name="address_line_2"
                        autoComplete="address-line2"
                        placeholder="详细地址 2（选填）"
                        value={addressForm.address_line_2}
                        onChange={(e) =>
                          setAddressForm((prev) => ({ ...prev, address_line_2: e.target.value }))
                        }
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                      <input
                        type="text"
                        name="postcode"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        required
                        pattern="[0-9]{5}"
                        maxLength={5}
                        title="请输入5位马来西亚邮编"
                        placeholder="邮编 Postcode (5位数字) *"
                        value={addressForm.postcode}
                        onChange={(e) =>
                          setAddressForm((prev) => ({ ...prev, postcode: e.target.value }))
                        }
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                      <input
                        type="text"
                        name="city"
                        autoComplete="address-level2"
                        required
                        placeholder="城市 City *"
                        value={addressForm.city}
                        onChange={(e) =>
                          setAddressForm((prev) => ({ ...prev, city: e.target.value }))
                        }
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                      <label className="sm:col-span-2 inline-flex items-center gap-2 px-2 text-slate-700 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={addressForm.is_default}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, is_default: e.target.checked }))
                          }
                          className="rounded text-brand-500"
                        />
                        设为默认收货地址
                      </label>
                      <div className="sm:col-span-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAddressFormOpen(false);
                            setAddressForm(EMPTY_ADDRESS_FORM);
                          }}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          disabled={savingAddress}
                          className="px-4 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                        >
                          {savingAddress
                            ? '保存中...'
                            : addressForm.id
                            ? '更新地址'
                            : '保存新地址'}
                        </button>
                      </div>
                    </form>
                  )}

                  {buyerAddresses.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 text-slate-400">
                      暂未保存常用收货地址
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {buyerAddresses.map((addr) => (
                        <div
                          key={addr.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1 flex flex-col justify-between"
                        >
                          <div className="space-y-0.5">
                            <div className="font-bold text-slate-800">
                              {addr.recipient_name} · {addr.phone}
                              {addr.is_default && (
                                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-brand-100 text-brand-700">
                                  默认
                                </span>
                              )}
                            </div>
                            <div className="text-slate-600">
                              {addr.address_line_1} {addr.address_line_2}
                            </div>
                            <div className="text-slate-500">
                              {[addr.postcode, addr.city].filter(Boolean).join(' ')}
                              {addr.state ? `, ${addr.state}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-200/70">
                            <button
                              type="button"
                              onClick={() => {
                                setAddressForm({
                                  id: addr.id,
                                  recipient_name: addr.recipient_name || '',
                                  phone: addr.phone || '',
                                  address_line_1: addr.address_line_1 || '',
                                  address_line_2: addr.address_line_2 || '',
                                  postcode: addr.postcode || '',
                                  city: addr.city || '',
                                  state: '',
                                  is_default: Boolean(addr.is_default),
                                });
                                setAddressFormOpen(true);
                              }}
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                            >
                              <Edit3 className="w-3 h-3" /> 编辑
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAddress(addr.id)}
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-rose-600 hover:bg-rose-50 font-semibold"
                            >
                              <Trash2 className="w-3 h-3" /> 删除
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    最近登录安全记录（{buyerLoginLogs.length}）
                  </div>
                  {buyerLoginLogs.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 text-slate-400">
                      暂无最近登录记录
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden max-h-40 overflow-y-auto">
                      {buyerLoginLogs.map((log) => (
                        <div
                          key={log.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="font-medium text-slate-700 whitespace-nowrap">
                            {formatDateTimeMY(log.created_at)}
                          </span>
                          <span className="text-slate-500 truncate max-w-md" title={log.user_agent}>
                            {log.user_agent || 'Web Client'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2">
                  <div className="font-bold text-slate-800">
                    历史订单记录（{buyerOrders.length}）
                  </div>
                  {buyerOrders.length === 0 ? (
                    <div className="p-6 text-center text-slate-500 border border-slate-200 rounded-2xl">
                      该买家暂无下单记录
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                      {buyerOrders.map((o) => (
                        <div
                          key={o.id}
                          className="p-3.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{o.order_number}</div>
                            <div className="text-slate-500">
                              {o.merchants?.store_name} · {formatDateTimeMY(o.created_at)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-brand-600">
                              {formatMYR(o.total_myr)}
                            </span>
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
              </>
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
              <h3 className="text-base font-bold text-slate-900">编辑买家资料与状态</h3>
              <button
                type="button"
                onClick={() => setEditingBuyer(null)}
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

            <div>
              <label className="block font-semibold text-slate-700 mb-1">登录邮箱</label>
              <input
                type="text"
                disabled
                value={editingBuyer.email}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500"
              />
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
            <div>
              <label className="block font-semibold text-slate-700 mb-1">头像链接（选填）</label>
              <input
                type="url"
                value={editForm.avatar_url}
                onChange={(e) => setEditForm({ ...editForm, avatar_url: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">账号状态</label>
              <select
                value={editForm.account_status}
                onChange={(e) => setEditForm({ ...editForm, account_status: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="active">正常启用</option>
                <option value="suspended">已停用</option>
              </select>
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

      {walletTarget && (
        <AdminWalletAdjustModal
          targetUser={walletTarget}
          onClose={() => setWalletTarget(null)}
          onSuccess={async () => {
            setNotice('买家钱包余额调整成功。');
            await load();
          }}
        />
      )}

      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-3xl w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">创建 / 批量生成买家账号</h3>
                <p className="text-slate-500">
                  自动生成英文华人姓名与大马手机号，默认登录密码统一为{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-brand-600 font-bold">
                    {DEFAULT_BUYER_PASSWORD}
                  </code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreateMode('batch');
                  setCreateError('');
                }}
                className={`px-3.5 py-2 rounded-xl font-semibold border transition ${
                  createMode === 'batch'
                    ? 'bg-brand-50 border-brand-300 text-brand-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                批量生成买家（华人名）
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMode('single');
                  setCreateError('');
                }}
                className={`px-3.5 py-2 rounded-xl font-semibold border transition ${
                  createMode === 'single'
                    ? 'bg-brand-50 border-brand-300 text-brand-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                创建单个买家
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateBuyers} className="space-y-4">
              {createMode === 'batch' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">生成数量（1~50）</label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={batchCount}
                        onChange={(e) => {
                          const v = Math.min(50, Math.max(1, Number(e.target.value) || 1));
                          setBatchCount(v);
                          regenerateBatchPreview(v, batchPrefix, batchDomain, batchPassword);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">邮箱前缀</label>
                      <input
                        type="text"
                        value={batchPrefix}
                        onChange={(e) => {
                          setBatchPrefix(e.target.value);
                          regenerateBatchPreview(batchCount, e.target.value, batchDomain, batchPassword);
                        }}
                        placeholder="buyer"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">邮箱域名</label>
                      <input
                        type="text"
                        value={batchDomain}
                        onChange={(e) => {
                          setBatchDomain(e.target.value);
                          regenerateBatchPreview(batchCount, batchPrefix, e.target.value, batchPassword);
                        }}
                        placeholder="myyoupin-buyer.com"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">默认密码</label>
                      <input
                        type="text"
                        required
                        minLength={8}
                        value={batchPassword}
                        onChange={(e) => {
                          setBatchPassword(e.target.value);
                          regenerateBatchPreview(batchCount, batchPrefix, batchDomain, e.target.value);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">
                      待创建预览列表（共 {batchPreview.length} 位华人买家，可直接微调）
                    </span>
                    <button
                      type="button"
                      onClick={() => regenerateBatchPreview()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      重新生成华人名单
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 font-semibold">#</th>
                          <th className="px-3 py-2 font-semibold">华人姓名</th>
                          <th className="px-3 py-2 font-semibold">登录邮箱</th>
                          <th className="px-3 py-2 font-semibold">手机号码</th>
                          <th className="px-3 py-2 font-semibold">默认密码</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {batchPreview.map((row, idx) => (
                          <tr key={row.email + idx} className="hover:bg-slate-50/70">
                            <td className="px-3 py-1.5 text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-1.5">
                              <input
                                type="text"
                                value={row.full_name}
                                onChange={(e) => {
                                  const next = [...batchPreview];
                                  next[idx] = { ...next[idx], full_name: e.target.value };
                                  setBatchPreview(next);
                                }}
                                className="w-32 px-2 py-1 rounded-lg border border-slate-200"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <input
                                type="email"
                                value={row.email}
                                onChange={(e) => {
                                  const next = [...batchPreview];
                                  next[idx] = { ...next[idx], email: e.target.value };
                                  setBatchPreview(next);
                                }}
                                className="w-full min-w-[200px] px-2 py-1 rounded-lg border border-slate-200 font-mono"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <input
                                type="text"
                                value={row.phone}
                                onChange={(e) => {
                                  const next = [...batchPreview];
                                  next[idx] = { ...next[idx], phone: e.target.value };
                                  setBatchPreview(next);
                                }}
                                className="w-28 px-2 py-1 rounded-lg border border-slate-200 font-mono"
                              />
                            </td>
                            <td className="px-3 py-1.5 font-mono text-slate-600">{row.password}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">华人姓名</label>
                      <button
                        type="button"
                        onClick={() =>
                          setSingleForm((prev) => ({ ...prev, full_name: generateChineseName() }))
                        }
                        className="text-[11px] text-brand-600 hover:underline font-semibold"
                      >
                        随机生成华人名
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={singleForm.full_name}
                      onChange={(e) => setSingleForm({ ...singleForm, full_name: e.target.value })}
                      placeholder="例如：Tan Wei Jie"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">登录邮箱</label>
                    <input
                      type="email"
                      required
                      value={singleForm.email}
                      onChange={(e) => setSingleForm({ ...singleForm, email: e.target.value })}
                      placeholder="buyer@example.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">手机号码</label>
                    <input
                      type="text"
                      value={singleForm.phone}
                      onChange={(e) => setSingleForm({ ...singleForm, phone: e.target.value })}
                      placeholder="012-3456789"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">默认密码（至少8位）</label>
                    <input
                      type="text"
                      required
                      minLength={8}
                      value={singleForm.password}
                      onChange={(e) => setSingleForm({ ...singleForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                    />
                  </div>
                </div>
              )}

              {createResult?.created?.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-800">
                      成功创建 {createResult.created.length} 个买家账号
                      {createResult.failed?.length
                        ? `（${createResult.failed.length} 个失败）`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCreatedAccounts}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-700 font-semibold hover:bg-emerald-100"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedAccounts ? '已复制账号密码' : '复制全部账号密码'}
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto bg-white rounded-xl border border-emerald-200 p-2 font-mono text-[11px] text-slate-700 space-y-0.5">
                    {createResult.created.map((acc) => (
                      <div key={acc.id}>
                        {acc.full_name} | {acc.email} | {acc.phone || '-'} | 密码: {acc.password}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  关闭
                </button>
                <button
                  type="submit"
                  disabled={creatingBuyers}
                  className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
                >
                  {creatingBuyers
                    ? '创建中...'
                    : createMode === 'batch'
                      ? `确认批量创建 (${batchPreview.length} 个)`
                      : '确认创建买家'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

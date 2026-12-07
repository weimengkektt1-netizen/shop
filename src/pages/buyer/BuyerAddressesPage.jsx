import { useEffect, useState } from 'react';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  deleteBuyerAddress,
  fetchBuyerAddresses,
  saveBuyerAddress,
} from '../../services/buyerService.js';
import { MALAYSIA_STATES } from '../../lib/constants.js';
import { isValidMalaysiaPostcode } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';

const EMPTY_FORM = {
  recipient_name: '',
  phone: '',
  address_line_1: '',
  address_line_2: '',
  postcode: '',
  city: '',
  state: 'W.P. Kuala Lumpur',
  is_default: false,
};

export default function BuyerAddressesPage() {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAddresses = async () => {
    setLoading(true);
    try {
      const list = await fetchBuyerAddresses(user.id);
      setAddresses(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id) loadAddresses();
  }, [user?.id]);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!isValidMalaysiaPostcode(form.postcode)) {
      setError('请输入正确的 5 位马来西亚邮编（例如 50450）。');
      return;
    }
    setSaving(true);
    try {
      await saveBuyerAddress(user.id, form);
      setForm(EMPTY_FORM);
      setShowForm(false);
      await loadAddresses();
    } catch (err) {
      setError(err.message || '保存地址失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    await deleteBuyerAddress(user.id, id);
    await loadAddresses();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">我的收货地址</h2>
          <p className="text-xs text-slate-500">管理您的马来西亚配送地址，结账时可一键选用</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY_FORM);
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          {showForm ? '取消新增' : '新增收货地址'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">新增马来西亚地址</h3>
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <input
              type="text"
              required
              placeholder="收件人姓名 *"
              value={form.recipient_name}
              onChange={(e) => setForm({ ...form, recipient_name: e.target.value })}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="tel"
              required
              placeholder="联系电话 *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              required
              placeholder="详细地址 * (No. / Jalan / Taman)"
              value={form.address_line_1}
              onChange={(e) => setForm({ ...form, address_line_1: e.target.value })}
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              required
              maxLength={5}
              placeholder="5位邮编 (Postcode) *"
              value={form.postcode}
              onChange={(e) => setForm({ ...form, postcode: e.target.value })}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              required
              placeholder="城市 (City) *"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <select
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
            >
              {MALAYSIA_STATES.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
              className="rounded text-brand-500"
            />
            设为默认收货地址
          </label>
          <div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-brand-500 text-white text-xs font-semibold"
            >
              {saving ? '保存中...' : '保存地址'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : addresses.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="暂无收货地址"
          description="添加您的马来西亚收货地址，下单时可快速选择。"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card flex justify-between gap-4"
            >
              <div className="space-y-1 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{addr.recipient_name}</span>
                  <span className="text-slate-500 text-xs">{addr.phone}</span>
                  {addr.is_default && (
                    <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[10px] font-bold">
                      默认
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">{addr.address_line_1}</p>
                <p className="text-xs text-slate-500">
                  {addr.postcode} {addr.city}, {addr.state}, Malaysia
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(addr.id)}
                className="p-2 h-fit rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                title="删除地址"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

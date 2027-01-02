import { useEffect, useState } from 'react';
import { MapPin, Plus, Trash2, Edit3, Star } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import {
  deleteBuyerAddress,
  fetchBuyerAddresses,
  saveBuyerAddress,
} from '../../services/buyerService.js';
import { isValidMalaysiaPostcode } from '../../lib/formatters.js';
import EmptyState from '../../components/common/EmptyState.jsx';

const EMPTY_FORM = {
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

export default function BuyerAddressesPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadAddresses = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchBuyerAddresses(user.id);
      setAddresses(list);
    } catch (err) {
      setError(err.message || '加载收货地址失败');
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

  const handleEdit = (addr) => {
    setError('');
    setForm({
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
    setShowForm(true);
  };

  const handleSetDefault = async (addr) => {
    setBusyId(addr.id);
    setError('');
    try {
      await saveBuyerAddress(user.id, { ...addr, is_default: true });
      await loadAddresses();
    } catch (err) {
      setError(err.message || '设置默认地址失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('确定要删除这个收货地址吗？')) return;
    setBusyId(id);
    setError('');
    try {
      await deleteBuyerAddress(user.id, id);
      await loadAddresses();
    } catch (err) {
      setError(err.message || '删除地址失败');
    } finally {
      setBusyId(null);
    }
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
            setError('');
            setForm(EMPTY_FORM);
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          {showForm ? '取消' : '新增收货地址'}
        </button>
      </div>

      {error && !showForm && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">
            {form.id ? '编辑马来西亚地址' : '新增马来西亚地址'}
          </h3>
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <input
              type="text"
              name="recipient_name"
              autoComplete="name"
              required
              placeholder="收件人姓名 *"
              value={form.recipient_name}
              onChange={(e) => setForm((prev) => ({ ...prev, recipient_name: e.target.value }))}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="tel"
              name="phone"
              autoComplete="tel"
              inputMode="tel"
              required
              placeholder="联系电话 *"
              value={form.phone}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              name="address_line_1"
              autoComplete="address-line1"
              required
              placeholder="详细地址 * (No. / Jalan / Taman)"
              value={form.address_line_1}
              onChange={(e) => setForm((prev) => ({ ...prev, address_line_1: e.target.value }))}
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              name="address_line_2"
              autoComplete="address-line2"
              placeholder={`${t('addressLine2Label')} (Unit / Condo / Floor)`}
              value={form.address_line_2}
              onChange={(e) => setForm((prev) => ({ ...prev, address_line_2: e.target.value }))}
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              name="postcode"
              autoComplete="postal-code"
              inputMode="numeric"
              required
              maxLength={5}
              placeholder="5位邮编 (Postcode) *"
              value={form.postcode}
              onChange={(e) => setForm((prev) => ({ ...prev, postcode: e.target.value }))}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <input
              type="text"
              name="city"
              autoComplete="address-level2"
              required
              placeholder="城市 (City) *"
              value={form.city}
              onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm((prev) => ({ ...prev, is_default: e.target.checked }))}
              className="rounded text-brand-500"
            />
            设为默认收货地址
          </label>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold disabled:opacity-50"
            >
              {saving ? '保存中...' : form.id ? '更新地址' : '保存地址'}
            </button>
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_FORM);
                setShowForm(false);
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold"
            >
              取消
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
              className={`bg-white border rounded-2xl p-5 shadow-card flex flex-col justify-between gap-3 ${
                addr.is_default ? 'border-brand-300 ring-1 ring-brand-500/10' : 'border-slate-200'
              }`}
            >
              <div className="space-y-1 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{addr.recipient_name}</span>
                  <span className="text-slate-500 text-xs">{addr.phone}</span>
                  {addr.is_default && (
                    <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[10px] font-bold">
                      {t('defaultBadge')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">
                  {addr.address_line_1}
                  {addr.address_line_2 ? `, ${addr.address_line_2}` : ''}
                </p>
                <p className="text-xs text-slate-500">
                  {[addr.postcode, addr.city].filter(Boolean).join(' ')}
                  {addr.state ? `, ${addr.state}` : ''}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
                {!addr.is_default && (
                  <button
                    type="button"
                    disabled={busyId === addr.id}
                    onClick={() => handleSetDefault(addr)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-slate-700 font-semibold disabled:opacity-50"
                  >
                    <Star className="w-3.5 h-3.5" /> {t('setDefault')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === addr.id}
                  onClick={() => handleEdit(addr)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-50"
                >
                  <Edit3 className="w-3.5 h-3.5" /> {t('editAddress')}
                </button>
                <button
                  type="button"
                  disabled={busyId === addr.id}
                  onClick={() => handleDelete(addr.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                  title="删除地址"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

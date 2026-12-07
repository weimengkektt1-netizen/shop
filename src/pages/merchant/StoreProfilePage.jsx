import { useEffect, useState } from 'react';
import { CheckCircle2, Store } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { updateMerchantStoreProfile } from '../../services/merchantService.js';
import { MALAYSIA_STATES } from '../../lib/constants.js';

export default function StoreProfilePage() {
  const { merchantInfo, refreshProfile } = useAuth();
  const [form, setForm] = useState({
    store_name: '',
    description: '',
    logo_url: '',
    banner_url: '',
    ssm_registration_no: '',
    state: 'W.P. Kuala Lumpur',
    city: '',
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (merchantInfo) {
      setForm({
        store_name: merchantInfo.store_name || '',
        description: merchantInfo.description || '',
        logo_url: merchantInfo.logo_url || '',
        banner_url: merchantInfo.banner_url || '',
        ssm_registration_no: merchantInfo.ssm_registration_no || '',
        state: merchantInfo.state || 'W.P. Kuala Lumpur',
        city: merchantInfo.city || '',
      });
    }
  }, [merchantInfo]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);
    try {
      await updateMerchantStoreProfile(merchantInfo.id, form);
      await refreshProfile();
      setMessage('店铺资料已成功保存。');
    } catch (err) {
      setError(err.message || '保存店铺资料失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
          <Store className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">店铺档案设置</h2>
          <p className="text-xs text-slate-500">管理您的店铺名称、简介、Logo 与马来西亚发货地区</p>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">店铺名称 *</label>
            <input
              type="text"
              required
              value={form.store_name}
              onChange={(e) => setForm({ ...form, store_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              马来西亚 SSM 商业注册号（选填）
            </label>
            <input
              type="text"
              value={form.ssm_registration_no}
              onChange={(e) => setForm({ ...form, ssm_registration_no: e.target.value })}
              placeholder="例如：202301012345 (1234567-X)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">所在州属</label>
            <select
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
            >
              {MALAYSIA_STATES.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">所在城市</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">店铺 Logo URL</label>
            <input
              type="url"
              value={form.logo_url}
              onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">店铺横幅 Banner URL</label>
            <input
              type="url"
              value={form.banner_url}
              onChange={(e) => setForm({ ...form, banner_url: e.target.value })}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">店铺简介</label>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
        >
          {saving ? '保存中...' : '保存店铺资料'}
        </button>
      </form>
    </div>
  );
}

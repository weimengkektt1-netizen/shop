import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Store, Upload, ExternalLink } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  updateMerchantStoreProfile,
  uploadProductMediaFile,
} from '../../services/merchantService.js';
import { MALAYSIA_STATES } from '../../lib/constants.js';
import SellerBadge from '../../components/common/SellerBadge.jsx';

export default function StoreProfilePage() {
  const { user, merchantInfo, refreshProfile } = useAuth();
  const [form, setForm] = useState({
    store_name: '',
    description: '',
    logo_url: '',
    banner_url: '',
    ssm_registration_no: '',
    state: 'W.P. Kuala Lumpur',
    city: '',
  });
  const [uploadingField, setUploadingField] = useState('');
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

  const handleUploadAsset = async (field, e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingField(field);
    setError('');
    setMessage('');
    try {
      const url = await uploadProductMediaFile(user.id, file);
      setForm((prev) => ({ ...prev, [field]: url }));
      setMessage(field === 'logo_url' ? '店铺 Logo 上传成功，请点击底部保存生效。' : '店铺 Banner 上传成功，请点击底部保存生效。');
    } catch (err) {
      setError(err.message || '图片上传失败');
    } finally {
      setUploadingField('');
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!merchantInfo?.id) {
      setError('当前账号尚未关联有效店铺档案，请联系管理员核查。');
      return;
    }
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center overflow-hidden">
            {form.logo_url ? (
              <img src={form.logo_url} alt="店铺 Logo" className="w-full h-full object-cover" />
            ) : (
              <Store className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">店铺档案设置</h2>
              <SellerBadge value={merchantInfo?.seller_badge} />
            </div>
            <p className="text-xs text-slate-500">管理您的店铺名称、简介、Logo、横幅与马来西亚发货地区（卖家认证标签由平台管理员审核评定）</p>
          </div>
        </div>
        {merchantInfo?.slug && (
          <Link
            to={`/stores/${merchantInfo.slug}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            预览店铺主页 <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {form.banner_url && (
        <div className="h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
          <img src={form.banner_url} alt="店铺横幅预览" className="w-full h-full object-cover" />
        </div>
      )}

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
            <label className="block text-xs font-semibold text-slate-700 mb-1">店铺 Logo</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={form.logo_url}
                onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                placeholder="https://..."
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
              />
              <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploadingField === 'logo_url' ? '上传中' : '上传'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={Boolean(uploadingField)}
                  onChange={(e) => handleUploadAsset('logo_url', e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">店铺横幅 Banner</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={form.banner_url}
                onChange={(e) => setForm({ ...form, banner_url: e.target.value })}
                placeholder="https://..."
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
              />
              <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploadingField === 'banner_url' ? '上传中' : '上传'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={Boolean(uploadingField)}
                  onChange={(e) => handleUploadAsset('banner_url', e)}
                  className="hidden"
                />
              </label>
            </div>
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
          disabled={saving || Boolean(uploadingField)}
          className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
        >
          {saving ? '保存中...' : '保存店铺资料'}
        </button>
      </form>
    </div>
  );
}

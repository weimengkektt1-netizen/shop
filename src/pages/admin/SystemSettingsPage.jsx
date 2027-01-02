import { useEffect, useState } from 'react';
import { CheckCircle2, Settings, Truck, Megaphone } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchPlatformSettings } from '../../services/catalogService.js';
import { updatePlatformSettingsAdmin } from '../../services/adminService.js';
import {
  fetchTopupSupportUrl,
  saveTopupSupportUrlAdmin,
} from '../../services/financeService.js';
import { DEFAULT_PLATFORM_SETTINGS } from '../../lib/constants.js';
import AdminShippingCarriersTab from '../../components/admin/AdminShippingCarriersTab.jsx';
import NotificationCenterPanel from '../../components/notifications/NotificationCenterPanel.jsx';

export default function SystemSettingsPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('general');
  const [form, setForm] = useState(DEFAULT_PLATFORM_SETTINGS);
  const [topupSupportUrl, setTopupSupportUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchPlatformSettings().then(setForm).catch(() => {});
    fetchTopupSupportUrl().then(setTopupSupportUrl).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const [updated, savedUrl] = await Promise.all([
        updatePlatformSettingsAdmin(form, user.id),
        saveTopupSupportUrlAdmin(topupSupportUrl, user.id),
      ]);
      setForm(updated);
      setTopupSupportUrl(savedUrl);
      setSaved(true);
    } catch (err) {
      setError(err.message || '保存平台设置失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap gap-1.5 bg-white border border-slate-200 p-1.5 rounded-2xl shadow-card text-xs font-semibold">
        {[
          { key: 'general', label: '基础参数与默认费率', icon: Settings },
          { key: 'logistics', label: '物流承运商与按重运费规则', icon: Truck },
          { key: 'broadcast', label: '全站公告与通知推送', icon: Megaphone },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl transition ${
                activeTab === t.key
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'logistics' ? (
        <AdminShippingCarriersTab />
      ) : activeTab === 'broadcast' ? (
        <NotificationCenterPanel />
      ) : (
        <div className="max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">平台系统设置</h2>
              <p className="text-xs text-slate-500">
                配置马来西亚全站运费标准、免邮门槛与平台抽佣比例
              </p>
            </div>
          </div>

      {saved && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          平台系统设置已更新并生效。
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">平台名称</label>
            <input
              type="text"
              required
              value={form.platform_name}
              onChange={(e) => setForm({ ...form, platform_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">客服邮箱</label>
            <input
              type="email"
              required
              value={form.support_email}
              onChange={(e) => setForm({ ...form, support_email: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              商城顶部公告条文案
            </label>
            <input
              type="text"
              value={form.announcement_text || ''}
              onChange={(e) => setForm({ ...form, announcement_text: e.target.value })}
              placeholder="例如：全马本地直发 · 单店满 RM 69 免运费"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              单店免邮门槛 (RM)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.free_shipping_threshold_myr}
              onChange={(e) =>
                setForm({ ...form, free_shipping_threshold_myr: e.target.value })
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              西马标准运费 (RM)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.west_my_shipping_fee_myr}
              onChange={(e) =>
                setForm({ ...form, west_my_shipping_fee_myr: e.target.value })
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              东马标准运费 (RM)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.east_my_shipping_fee_myr}
              onChange={(e) =>
                setForm({ ...form, east_my_shipping_fee_myr: e.target.value })
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              平台服务费比例 (%)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="50"
              value={form.platform_commission_pct}
              onChange={(e) =>
                setForm({ ...form, platform_commission_pct: e.target.value })
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              联系客服充值跳转网址（选填）
            </label>
            <input
              type="url"
              value={topupSupportUrl}
              onChange={(e) => setTopupSupportUrl(e.target.value)}
              placeholder="例如：https://wa.me/60123456789 或 https://t.me/your_cs（留空则打开站内在线客服）"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              填写 WhatsApp 链接（如 https://wa.me/601111111111）时，点击按钮会自动带入「你好我需要充值 RM 金额」；也可自定义链接中的 {'{amount}'} 占位符。留空则打开站内在线客服。
            </p>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              品牌 Logo URL（留空默认使用站内新 Logo：/logo.png）
            </label>
            <div className="flex items-center gap-3">
              <img
                src={form.logo_url || '/logo.png'}
                alt="当前品牌 Logo 预览"
                className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                onError={(e) => {
                  e.currentTarget.src = '/logo.png';
                }}
              />
              <input
                type="text"
                value={form.logo_url || ''}
                onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                placeholder="/logo.png 或 https://..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              网站 SEO 标题 (SEO Title)
            </label>
            <input
              type="text"
              value={form.seo_title || ''}
              onChange={(e) => setForm({ ...form, seo_title: e.target.value })}
              placeholder="大马优品 MYYouPin · 优选好物，品质生活"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              SEO 关键词与描述
            </label>
            <input
              type="text"
              value={form.seo_keywords || ''}
              onChange={(e) => setForm({ ...form, seo_keywords: e.target.value })}
              placeholder="关键词，逗号分隔"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 mb-2"
            />
            <textarea
              rows={2}
              value={form.seo_description || ''}
              onChange={(e) => setForm({ ...form, seo_description: e.target.value })}
              placeholder="搜索引擎摘要描述..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              页脚版权信息 (Footer Copyright)
            </label>
            <input
              type="text"
              value={form.footer_copyright || ''}
              onChange={(e) => setForm({ ...form, footer_copyright: e.target.value })}
              placeholder="© 2026 大马优品 MYYouPin Malaysia Marketplace."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.allow_buyer_registration !== false}
              onChange={(e) =>
                setForm({ ...form, allow_buyer_registration: e.target.checked })
              }
              className="rounded text-brand-500"
            />
            开放公开买家注册
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(form.allow_merchant_registration)}
              onChange={(e) =>
                setForm({ ...form, allow_merchant_registration: e.target.checked })
              }
              className="rounded text-brand-500"
            />
            展示入驻申请入口
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={Boolean(form.maintenance_mode)}
            onChange={(e) => setForm({ ...form, maintenance_mode: e.target.checked })}
            className="rounded text-brand-500"
          />
          开启系统维护模式（Maintenance Mode）
        </label>

        <div>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
          >
            {saving ? '保存中...' : '保存平台设置'}
          </button>
        </div>
      </form>
    </div>
      )}
    </div>
  );
}

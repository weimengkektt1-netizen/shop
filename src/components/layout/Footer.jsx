import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  ShieldCheck,
  MessageCircle,
  Globe,
  Smartphone,
  QrCode,
  Mail,
} from 'lucide-react';
import { openSupportChatWidget } from '../support/SupportChatWidget.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { DEFAULT_PLATFORM_SETTINGS, DEFAULT_SITE_LOGO_URL } from '../../lib/constants.js';
import { fetchPlatformSettings } from '../../services/catalogService.js';
import {
  BadgeTile,
  LOGISTICS_BADGES,
  PAYMENT_BADGES,
} from './PaymentLogisticsBadges.jsx';

export default function Footer() {
  const { t } = useLanguage();
  const [settings, setSettings] = useState(DEFAULT_PLATFORM_SETTINGS);

  useEffect(() => {
    fetchPlatformSettings().then(setSettings).catch(() => {});
  }, []);
  return (
    <footer className="bg-slate-50 border-t border-slate-200 text-slate-600 mt-14">
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-10 border-b border-slate-200">
          {/* Column 1: Customer Service */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              {t('footerCustService')}
            </h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li>
                <button
                  type="button"
                  onClick={openSupportChatWidget}
                  className="hover:text-brand-600 transition text-left"
                >
                  {t('helpSupport')}
                </button>
              </li>
              <li>
                <Link to="/products" className="hover:text-brand-600 transition">
                  {t('allProducts')}
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-brand-600 transition">
                  {t('myCartTitle')}
                </Link>
              </li>
              <li>
                <Link to="/checkout" className="hover:text-brand-600 transition">
                  {t('checkoutTitle')}
                </Link>
              </li>
              <li>
                <Link to="/buyer/orders" className="hover:text-brand-600 transition">
                  {t('ordersTitle')}
                </Link>
              </li>
              <li>
                <Link to="/buyer/addresses" className="hover:text-brand-600 transition">
                  {t('shippingAddressTitle')}
                </Link>
              </li>
              <li>
                <Link to="/forgot-password" className="hover:text-brand-600 transition">
                  账号找回密码
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 2: About MYYouPin */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              {t('footerAbout')}
            </h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li>
                <Link to="/" className="hover:text-brand-600 transition">
                  {t('backHome')}
                </Link>
              </li>
              <li>
                <Link to="/categories" className="hover:text-brand-600 transition">
                  {t('categories')}
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-brand-600 transition">
                  {t('registerTitle')}
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-brand-600 transition">
                  {t('loginTitle')}
                </Link>
              </li>
              <li>
                <Link to="/merchant" className="hover:text-brand-600 transition">
                  商家管理工作台
                </Link>
              </li>
              <li>
                <Link to="/agent" className="hover:text-brand-600 transition">
                  区域代理管理中心
                </Link>
              </li>
              <li>
                <Link to="/buyer/wishlist" className="hover:text-brand-600 transition">
                  我的心愿收藏夹
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Payment + Logistics Grids (Shopee-style 3-column image tile grids) */}
          <div className="sm:col-span-2 lg:col-span-4 space-y-6">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
                PAYMENT · 支持付款方式
              </h4>
              <div className="grid grid-cols-3 gap-2 w-fit">
                {PAYMENT_BADGES.map((badge) => (
                  <BadgeTile key={badge.id} badge={badge} />
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
                LOGISTICS · 支持物流配送
              </h4>
              <div className="grid grid-cols-3 gap-2 w-fit">
                {LOGISTICS_BADGES.map((badge) => (
                  <BadgeTile key={badge.id} badge={badge} />
                ))}
              </div>
            </div>
          </div>

          {/* Column 4: Follow Us */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              关注与沟通 · FOLLOW US
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500">
              <li>
                <button
                  type="button"
                  onClick={openSupportChatWidget}
                  className="inline-flex items-center gap-2 hover:text-brand-600 transition font-medium text-slate-700"
                >
                  <MessageCircle className="w-4 h-4 text-brand-500" />
                  <span>在线客服即时咨询</span>
                </button>
              </li>
              <li className="inline-flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-600" />
                <span>MYYouPin Malaysia</span>
              </li>
              <li className="inline-flex items-center gap-2">
                <Mail className="w-4 h-4 text-slate-500" />
                <a
                  href={`mailto:${settings?.support_email || 'cs@myyoupin.com'}`}
                  className="hover:text-brand-600 transition"
                >
                  {settings?.support_email || 'cs@myyoupin.com'}
                </a>
              </li>
              <li className="inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>实名商家认证审核</span>
              </li>
            </ul>
          </div>

          {/* Column 5: Storefront Access & Shipping Summary */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              大马优品商城 · MYYOUPIN
            </h4>
            <p className="text-xs font-semibold text-brand-600">
              {t('brandSub')}
            </p>
            <div className="flex items-start gap-3">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-orange-200/70 shadow-xs shrink-0 bg-white">
                <img
                  src={settings?.logo_url || DEFAULT_SITE_LOGO_URL}
                  alt={settings?.platform_name || '大马优品 MYYouPin'}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    if (e.currentTarget.dataset.fallbackApplied) return;
                    e.currentTarget.dataset.fallbackApplied = '1';
                    e.currentTarget.src = DEFAULT_SITE_LOGO_URL;
                  }}
                />
              </div>
              <div className="space-y-1.5 text-[11px] text-slate-500">
                <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 shadow-2xs flex items-center gap-1.5 text-slate-700 font-medium">
                  <Smartphone className="w-3.5 h-3.5 text-brand-500 shrink-0" />
                  <span>手机浏览器直购</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 shadow-2xs flex items-center gap-1.5 text-slate-700 font-medium">
                  <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>满 RM{Number(settings?.free_shipping_threshold_myr ?? 69)} 全马免邮</span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              支持西马（RM 8 起）及东马沙巴/砂拉越/纳闽（RM 15 起）全境配送，结账页支持以上全部支付与配送渠道。
            </p>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            {settings?.footer_copyright ||
              `© ${new Date().getFullYear()} ${settings?.platform_name || '大马优品 MYYouPin'} Malaysia. All rights reserved.`}
          </div>
          <div>
            国家与地区：马来西亚 (Malaysia) · 货币单位：MYR (RM) · 数据库 RLS 权限隔离
          </div>
        </div>
      </div>
    </footer>
  );
}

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
import {
  BadgeTile,
  LOGISTICS_BADGES,
  PAYMENT_BADGES,
} from './PaymentLogisticsBadges.jsx';

export default function Footer() {
  return (
    <footer className="bg-slate-50 border-t border-slate-200 text-slate-600 mt-14">
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-10 border-b border-slate-200">
          {/* Column 1: Customer Service */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              买家服务 · CUSTOMER SERVICE
            </h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li>
                <button
                  type="button"
                  onClick={openSupportChatWidget}
                  className="hover:text-brand-600 transition text-left"
                >
                  帮助中心与在线客服
                </button>
              </li>
              <li>
                <Link to="/products" className="hover:text-brand-600 transition">
                  全部严选好物
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-brand-600 transition">
                  我的购物车
                </Link>
              </li>
              <li>
                <Link to="/checkout" className="hover:text-brand-600 transition">
                  结账与付款指引
                </Link>
              </li>
              <li>
                <Link to="/buyer/orders" className="hover:text-brand-600 transition">
                  查询订单与物流追踪
                </Link>
              </li>
              <li>
                <Link to="/buyer/addresses" className="hover:text-brand-600 transition">
                  马来西亚收货地址管理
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
              关于大马优品 · ABOUT
            </h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li>
                <Link to="/" className="hover:text-brand-600 transition">
                  平台首页与简介
                </Link>
              </li>
              <li>
                <Link to="/categories" className="hover:text-brand-600 transition">
                  商品分类总览
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-brand-600 transition">
                  免费注册买家账号
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-brand-600 transition">
                  买家 / 商家登录入口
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
                <span>support@myyoupin.my</span>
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
            <div className="flex items-start gap-3">
              <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 shadow-xs flex flex-col items-center justify-center p-2 shrink-0">
                <QrCode className="w-11 h-11 text-slate-800" />
                <span className="text-[9px] font-bold text-brand-600 mt-0.5">MYYouPin</span>
              </div>
              <div className="space-y-1.5 text-[11px] text-slate-500">
                <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 shadow-2xs flex items-center gap-1.5 text-slate-700 font-medium">
                  <Smartphone className="w-3.5 h-3.5 text-brand-500 shrink-0" />
                  <span>手机浏览器直购</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 shadow-2xs flex items-center gap-1.5 text-slate-700 font-medium">
                  <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>满 RM69 全马免邮</span>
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
            © {new Date().getFullYear()} 大马优品 MYYouPin Malaysia. All rights reserved.
          </div>
          <div>
            国家与地区：马来西亚 (Malaysia) · 货币单位：MYR (RM) · 数据库 RLS 权限隔离
          </div>
        </div>
      </div>
    </footer>
  );
}

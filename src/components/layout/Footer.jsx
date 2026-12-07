import { Link } from 'react-router-dom';
import { ShoppingBag, ShieldCheck, Truck, CreditCard } from 'lucide-react';
import { openSupportChatWidget } from '../support/SupportChatWidget.jsx';

export default function Footer() {
  return (
    <footer className="bg-slate-900 text-slate-300 mt-16">
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-slate-800">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-500 flex items-center justify-center text-white">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <div className="text-lg font-extrabold text-white leading-none">
                  大马优品 <span className="text-brand-400">MYYouPin</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">马来西亚严选多商家商城</div>
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              专注服务马来西亚华人与本地家庭的品质电商平台，汇聚吉隆坡、槟城、怡保、新山及东马严选商家，全场以马币（MYR / RM）透明计价。
            </p>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-white mb-3">逛商城</h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <Link to="/products" className="hover:text-white transition">
                  全部严选好物
                </Link>
              </li>
              <li>
                <Link to="/categories" className="hover:text-white transition">
                  商品分类浏览
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-white transition">
                  我的购物车
                </Link>
              </li>
              <li>
                <Link to="/buyer/orders" className="hover:text-white transition">
                  查询订单状态
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-white mb-3">买家服务</h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <Link to="/register" className="hover:text-white transition">
                  买家免费注册
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-white transition">
                  账号登录
                </Link>
              </li>
              <li>
                <Link to="/forgot-password" className="hover:text-white transition">
                  找回密码
                </Link>
              </li>
              <li>
                <Link to="/buyer/addresses" className="hover:text-white transition">
                  马来西亚收货地址管理
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={openSupportChatWidget}
                  className="hover:text-white transition text-amber-300 font-medium"
                >
                  联系在线客服
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-white mb-3">平台保障与合规</h4>
            <ul className="space-y-2.5 text-xs text-slate-400">
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>商家均由平台或代理团队实名审核开通</span>
              </li>
              <li className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-sky-400 shrink-0" />
                <span>支持西马与东马（沙巴/砂拉越/纳闽）配送</span>
              </li>
              <li className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-400 shrink-0" />
                <span>支持 FPX / TNG eWallet / GrabPay / COD</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>© {new Date().getFullYear()} 大马优品 MYYouPin Malaysia. All rights reserved.</div>
          <div>货币单位：MYR (RM) · 严格遵循服务端角色权限与数据库 RLS 安全隔离</div>
        </div>
      </div>
    </footer>
  );
}

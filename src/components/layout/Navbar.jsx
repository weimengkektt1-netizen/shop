import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  ShoppingCart,
  Search,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  User,
  Sparkles,
  Headphones,
  Bell,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { DEFAULT_PLATFORM_SETTINGS, ROLE_DASHBOARD_HOME, ROLE_LABELS } from '../../lib/constants.js';
import { fetchPlatformSettings } from '../../services/catalogService.js';
import { fetchUnreadNotificationCount } from '../../services/notificationService.js';
import { openSupportChatWidget } from '../support/SupportChatWidget.jsx';

export default function Navbar() {
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_PLATFORM_SETTINGS);
  const [unreadNotif, setUnreadNotif] = useState(0);
  const { isAuthenticated, user, profile, role, signOut } = useAuth();
  const { totalCount } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    fetchPlatformSettings().then(setSettings).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setUnreadNotif(0);
      return;
    }
    fetchUnreadNotificationCount(user.id).then(setUnreadNotif).catch(() => {});
  }, [isAuthenticated, user?.id]);

  const handleSearch = (e) => {
    e.preventDefault();
    const q = searchTerm.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/products');
    setMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/');
    setMobileMenuOpen(false);
  };

  const dashboardPath = ROLE_DASHBOARD_HOME[role] || '/buyer';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      {/* Top Announcement Bar */}
      <div className="bg-slate-900 text-slate-200 text-xs py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              {settings?.announcement_text || '全马本地直发 · 单店满 RM 69 免运费'}
            </span>
            <span className="hidden sm:inline text-slate-600">|</span>
            <span className="hidden sm:inline text-slate-300">
              支持 优品钱包 · FPX · Touch &apos;n Go · GrabPay · 货到付款
            </span>
          </div>
          <div className="hidden md:flex items-center gap-4 text-slate-300">
            <Link to="/categories" className="hover:text-white transition">
              全部分类
            </Link>
            <Link to="/products" className="hover:text-white transition">
              热销严选
            </Link>
            <button
              type="button"
              onClick={openSupportChatWidget}
              className="inline-flex items-center gap-1 text-amber-300 hover:text-white transition"
            >
              <Headphones className="w-3.5 h-3.5" /> 联系客服
            </button>
          </div>
        </div>
      </div>

      {settings?.maintenance_mode && (
        <div className="bg-amber-500 text-white text-center text-xs font-semibold py-1.5 px-4">
          系统当前处于维护模式（Maintenance Mode），部分交易功能可能暂停，感谢理解！
        </div>
      )}

      {/* Main Nav */}
      <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center text-white shadow-sm group-hover:scale-105 transition-transform">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight text-slate-900 leading-none">
              大马<span className="text-brand-600">优品</span>
            </div>
            <div className="text-[10px] font-semibold text-slate-500 tracking-wider mt-0.5">
              MYYouPin · 严选商城
            </div>
          </div>
        </Link>

        {/* Desktop Search */}
        <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-xl relative">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜索大马好物、品牌商家、白咖啡、数码家电..."
            className="w-full pl-4 pr-12 py-2.5 rounded-xl bg-slate-100 border border-transparent focus:bg-white focus:border-brand-500 focus:outline-none text-sm transition"
          />
          <button
            type="submit"
            aria-label="搜索商品"
            className="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white flex items-center justify-center transition"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <nav className="hidden lg:flex items-center gap-1 mr-1">
            <Link
              to="/products"
              className="px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
            >
              全部商品
            </Link>
            <Link
              to="/categories"
              className="px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
            >
              分类浏览
            </Link>
          </nav>

          {isAuthenticated && (
            <Link
              to="/notifications"
              aria-label="消息通知"
              className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-600 transition"
            >
              <Bell className="w-5 h-5" />
              {unreadNotif > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center shadow">
                  {unreadNotif > 99 ? '99+' : unreadNotif}
                </span>
              )}
            </Link>
          )}
          <Link
            to="/cart"
            aria-label="购物车"
            className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-600 transition"
          >
            <ShoppingCart className="w-5 h-5" />
            {totalCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-brand-500 text-white text-[11px] font-bold flex items-center justify-center shadow">
                {totalCount > 99 ? '99+' : totalCount}
              </span>
            )}
          </Link>

          {isAuthenticated ? (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to={dashboardPath}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>{role === 'buyer' ? '买家中心' : '管理后台'}</span>
              </Link>
              <div className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl bg-slate-100 border border-slate-200">
                <div className="w-6 h-6 rounded-lg bg-brand-500 text-white text-xs font-bold flex items-center justify-center">
                  {(profile?.full_name || 'U').slice(0, 1).toUpperCase()}
                </div>
                <div className="text-left leading-tight">
                  <div className="text-xs font-semibold text-slate-900 max-w-[90px] truncate">
                    {profile?.full_name || '会员'}
                  </div>
                  <div className="text-[10px] text-slate-500">{ROLE_LABELS[role]}</div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="退出登录"
                  className="p-1 text-slate-400 hover:text-rose-600 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/login"
                className="px-3.5 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                登录
              </Link>
              <Link
                to="/register"
                className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-brand-500 hover:bg-brand-600 shadow-sm transition"
              >
                买家注册
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-xl bg-slate-100 text-slate-700"
            aria-label="打开菜单"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Search + Drawer */}
      <div className="md:hidden px-4 pb-3">
        <form onSubmit={handleSearch} className="relative">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜索大马好物、商家..."
            className="w-full pl-4 pr-11 py-2 rounded-xl bg-slate-100 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1.5 bottom-1.5 px-3 rounded-lg bg-brand-500 text-white flex items-center"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          <Link
            to="/products"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            全部商品
          </Link>
          <Link
            to="/categories"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            商品分类
          </Link>
          {isAuthenticated ? (
            <>
              <Link
                to={dashboardPath}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-brand-600 bg-brand-50"
              >
                <User className="w-4 h-4" />
                进入{role === 'buyer' ? '买家中心' : '管理后台'} ({ROLE_LABELS[role]})
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50"
              >
                退出登录
              </button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="text-center py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
              >
                登录
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="text-center py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold"
              >
                买家注册
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

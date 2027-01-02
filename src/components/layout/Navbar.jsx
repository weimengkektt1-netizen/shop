import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
  Package,
  Store,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { DEFAULT_PLATFORM_SETTINGS, ROLE_DASHBOARD_HOME, ROLE_LABELS, ROLES } from '../../lib/constants.js';
import { fetchPlatformSettings } from '../../services/catalogService.js';
import { fetchUnreadNotificationCount } from '../../services/notificationService.js';
import { fetchSourcingCartCountForUser } from '../../services/sourcingCartService.js';
import { SOURCING_CART_UPDATED_EVENT } from '../../lib/sourcingCart.js';
import { supabase } from '../../lib/supabase.js';
import { openSupportChatWidget } from '../support/SupportChatWidget.jsx';
import { readStorefrontCache, writeStorefrontCache } from '../../lib/storefrontCache.js';
import SellerBadge from '../common/SellerBadge.jsx';

export default function Navbar() {
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState(
    () =>
      readStorefrontCache('platform_settings', { maxAgeMs: 24 * 60 * 60 * 1000 }) ||
      DEFAULT_PLATFORM_SETTINGS
  );
  const [unreadNotif, setUnreadNotif] = useState(0);
  const [sourcingCartCount, setSourcingCartCount] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchHistory, setSearchHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('myyoupin_search_history_v1') || '[]');
    } catch {
      return [];
    }
  });
  const [suggestions, setSuggestions] = useState([]);
  const { isAuthenticated, user, profile, merchantInfo, role, signOut } = useAuth();
  const { totalCount } = useCart();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (location.pathname === '/search') {
      const q = new URLSearchParams(location.search).get('q') || '';
      setSearchTerm(q);
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    fetchPlatformSettings()
      .then((s) => {
        setSettings(s);
        writeStorefrontCache('platform_settings', s);
        if (s?.seo_title) {
          document.title = s.seo_title;
        }
        const setMeta = (name, content) => {
          if (!content) return;
          let tag = document.querySelector(`meta[name="${name}"]`);
          if (!tag) {
            tag = document.createElement('meta');
            tag.setAttribute('name', name);
            document.head.appendChild(tag);
          }
          tag.setAttribute('content', content);
        };
        setMeta('description', s?.seo_description);
        setMeta('keywords', s?.seo_keywords);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setUnreadNotif(0);
      return;
    }
    const refreshNotif = () => {
      fetchUnreadNotificationCount(user.id).then(setUnreadNotif).catch(() => {});
    };
    refreshNotif();
    window.addEventListener('myyoupin:notifications-updated', refreshNotif);
    return () => window.removeEventListener('myyoupin:notifications-updated', refreshNotif);
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    if (!isAuthenticated || role !== ROLES.MERCHANT || !user?.id) {
      setSourcingCartCount(0);
      return;
    }
    let cancelled = false;
    const refreshSourcingCart = () => {
      fetchSourcingCartCountForUser(user.id, 'self')
        .then((count) => {
          if (!cancelled) setSourcingCartCount(count);
        })
        .catch(() => {});
    };
    refreshSourcingCart();

    const handleCustomUpdate = (e) => {
      if (e?.detail && typeof e.detail.count === 'number' && (!e.detail.scopeKey || e.detail.scopeKey === 'self')) {
        setSourcingCartCount(e.detail.count);
      } else {
        refreshSourcingCart();
      }
    };
    window.addEventListener(SOURCING_CART_UPDATED_EVENT, handleCustomUpdate);
    window.addEventListener('storage', refreshSourcingCart);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel(`navbar-sourcing-cart-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'sourcing_cart_items',
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            refreshSourcingCart();
          }
        )
        .subscribe();
    }

    return () => {
      cancelled = true;
      window.removeEventListener(SOURCING_CART_UPDATED_EVENT, handleCustomUpdate);
      window.removeEventListener('storage', refreshSourcingCart);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [isAuthenticated, role, user?.id]);

  const handleSearch = (e) => {
    e.preventDefault();
    const domVal = e.currentTarget?.elements?.q?.value;
    const raw = typeof domVal === 'string' && domVal.length > 0 ? domVal : searchTerm;
    const q = raw.trim();
    if (q !== searchTerm) {
      setSearchTerm(q);
    }
    if (q) {
      const next = [q, ...searchHistory.filter((h) => h !== q)].slice(0, 6);
      setSearchHistory(next);
      try {
        localStorage.setItem('myyoupin_search_history_v1', JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
    }
    setSearchFocused(false);
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/products');
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    const q = searchTerm.trim();
    if (q.length < 1) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const { fetchProducts } = await import('../../services/catalogService.js');
        const list = await fetchProducts({ search: q, limit: 5 });
        setSuggestions(list.slice(0, 5));
      } catch {
        setSuggestions([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onAndroidBack = (e) => {
      e.preventDefault();
      setMobileMenuOpen(false);
    };
    window.addEventListener('myyoupin:android-back', onAndroidBack);
    return () => window.removeEventListener('myyoupin:android-back', onAndroidBack);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    await signOut();
    navigate('/');
    setMobileMenuOpen(false);
  };

  const dashboardPath = ROLE_DASHBOARD_HOME[role] || '/buyer';
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const canAccessSourcing = isAuthenticated &&
    [ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT].includes(role);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      {/* Top Announcement Bar */}
      <div className="bg-slate-900 text-slate-200 text-xs py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'zh' && settings?.announcement_text
                ? settings.announcement_text
                : t('announcementDefault')}
            </span>
            <span className="hidden sm:inline text-slate-600">|</span>
            <span className="hidden sm:inline text-slate-300">
              支持 优品钱包 · FPX · Touch &apos;n Go · GrabPay · 货到付款
            </span>
          </div>
          <div className="hidden md:flex items-center gap-4 text-slate-300">
            <div
              data-no-translate="true"
              className="inline-flex items-center bg-slate-800 rounded-lg p-0.5 text-[11px] font-semibold"
            >
              {[
                { id: 'zh', label: '中文' },
                { id: 'en', label: 'EN' },
                { id: 'ms', label: 'BM' },
              ].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLang(l.id)}
                  className={`px-2 py-0.5 rounded-md transition ${
                    lang === l.id ? 'bg-brand-500 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <Link to="/categories" className="hover:text-white transition">
              {t('categories')}
            </Link>
            <Link to="/products" className="hover:text-white transition">
              {t('allProducts')}
            </Link>
            <button
              type="button"
              onClick={openSupportChatWidget}
              className="inline-flex items-center gap-1 text-amber-300 hover:text-white transition"
            >
              <Headphones className="w-3.5 h-3.5" /> {t('support')}
            </button>
          </div>
        </div>
      </div>

      {settings?.maintenance_mode && (
        <div className="bg-amber-500 text-white text-center text-xs font-semibold py-1.5 px-4">
          {t('maintenanceBanner')}
        </div>
      )}

      {/* Main Nav */}
      <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
          {settings?.logo_url ? (
            <img
              src={settings.logo_url}
              alt={settings.platform_name || 'MYYouPin'}
              className="w-9 h-9 rounded-xl object-cover border border-slate-200 shadow-sm"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center text-white shadow-sm group-hover:scale-105 transition-transform">
              <ShoppingBag className="w-5 h-5" />
            </div>
          )}
          <div>
            <div className="text-lg font-extrabold tracking-tight text-slate-900 leading-none">
              {lang === 'zh' ? (
                <>
                  大马<span className="text-brand-600">优品</span>
                </>
              ) : (
                <>
                  MY<span className="text-brand-600">YouPin</span>
                </>
              )}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 tracking-wider mt-0.5">
              {t('brandSub')}
            </div>
          </div>
        </Link>

        {/* Desktop Search */}
        <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-xl relative">
          <input
            type="search"
            name="q"
            enterKeyHint="search"
            autoComplete="off"
            value={searchTerm}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full pl-4 pr-12 py-2.5 rounded-xl bg-slate-100 border border-transparent focus:bg-white focus:border-brand-500 focus:outline-none text-sm transition"
          />
          {searchFocused && (suggestions.length > 0 || searchHistory.length > 0) && (
            <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-3 space-y-2 text-xs">
              {suggestions.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 uppercase px-1">推荐商品</div>
                  {suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={() => {
                        setSearchFocused(false);
                        navigate(`/products/${p.slug || p.id}`);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-brand-50 text-slate-700 font-medium truncate"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
              {searchHistory.length > 0 && (
                <div className="pt-1 border-t border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 px-1">
                    <span>搜索历史</span>
                    <button
                      type="button"
                      onMouseDown={() => {
                        setSearchHistory([]);
                        localStorage.removeItem('myyoupin_search_history_v1');
                      }}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      清空
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {searchHistory.map((h) => (
                      <button
                        key={h}
                        type="button"
                        onMouseDown={() => {
                          setSearchTerm(h);
                          navigate(`/search?q=${encodeURIComponent(h)}`);
                        }}
                        className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-brand-50 text-slate-600 font-medium"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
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
              {t('allProducts')}
            </Link>
            <Link
              to="/categories"
              className="px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
            >
              {t('categories')}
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
          {canAccessSourcing && (
            <Link
              to="/sourcing"
              aria-label="选品库"
              title="选品库"
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
            >
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">选品库</span>
            </Link>
          )}
          {!isMerchantAccount ? (
            <Link
              to="/cart"
              aria-label={t('cart')}
              className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-600 transition"
            >
              <ShoppingCart className="w-5 h-5" />
              {totalCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-brand-500 text-white text-[11px] font-bold flex items-center justify-center shadow">
                  {totalCount > 99 ? '99+' : totalCount}
                </span>
              )}
            </Link>
          ) : (
            <Link
              to="/sourcing?cart=1#sourcing-cart"
              aria-label="选品库进货车"
              title="选品库进货车"
              className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-600 transition"
            >
              <ShoppingCart className="w-5 h-5" />
              {sourcingCartCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-brand-500 text-white text-[11px] font-bold flex items-center justify-center shadow">
                  {sourcingCartCount > 99 ? '99+' : sourcingCartCount}
                </span>
              )}
            </Link>
          )}

          {isAuthenticated ? (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to={dashboardPath}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>{role === 'buyer' ? t('buyerCenter') : t('dashboard')}</span>
              </Link>
              <div className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl bg-slate-100 border border-slate-200">
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name || '头像'}
                    className="w-6 h-6 rounded-lg object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-lg bg-brand-500 text-white text-xs font-bold flex items-center justify-center">
                    {(profile?.full_name || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="text-left leading-tight">
                  <div className="text-xs font-semibold text-slate-900 max-w-[90px] truncate">
                    {profile?.full_name || 'Member'}
                  </div>
                  {role === ROLES.MERCHANT && merchantInfo ? (
                    <div className="mt-0.5">
                      <SellerBadge value={merchantInfo.seller_badge} size="xs" />
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-500">{ROLE_LABELS[role]}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title={t('logout')}
                  className="p-1 text-slate-400 hover:text-rose-600 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/login?portal=buyer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition"
              >
                <User className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t('buyerLogin')}</span>
              </Link>
              <Link
                to="/login?portal=merchant"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-brand-200 bg-brand-50 text-xs sm:text-sm font-semibold text-brand-700 hover:bg-brand-100 transition"
              >
                <Store className="w-3.5 h-3.5 text-brand-600" />
                <span>{t('sellerLogin')}</span>
              </Link>
              <Link
                to="/register"
                className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-brand-500 hover:bg-brand-600 shadow-sm transition"
              >
                {t('register')}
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
      <div className="md:hidden px-4 pb-3 relative">
        <form onSubmit={handleSearch} className="relative">
          <input
            type="search"
            name="q"
            enterKeyHint="search"
            autoComplete="off"
            value={searchTerm}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 200)}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜索大马好物、商家..."
            className="w-full pl-4 pr-11 py-2 rounded-xl bg-slate-100 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <button
            type="submit"
            aria-label="搜索商品"
            className="absolute right-1.5 top-1.5 bottom-1.5 px-3 rounded-lg bg-brand-500 text-white flex items-center"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {searchFocused && (
          <div
            data-no-pull-refresh="true"
            className="absolute left-4 right-4 top-full mt-1 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-3 space-y-2.5 text-xs max-h-[60vh] overflow-y-auto"
          >
            {suggestions.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold text-slate-400 uppercase px-1">推荐商品</div>
                {suggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSearchFocused(false);
                      navigate(`/products/${p.slug || p.id}`);
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left px-2.5 py-2 rounded-xl hover:bg-brand-50 active:bg-brand-50 text-slate-700 font-medium"
                  >
                    <span className="truncate">{p.name}</span>
                    {p.price_myr != null && (
                      <span className="shrink-0 text-brand-600 font-bold">
                        RM {Number(p.price_myr).toFixed(2)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {searchHistory.length > 0 && (
              <div className="pt-1 border-t border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 px-1">
                  <span>最近搜索</span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSearchHistory([]);
                      try {
                        localStorage.removeItem('myyoupin_search_history_v1');
                      } catch {
                        // ignore
                      }
                    }}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    清空
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {searchHistory.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSearchTerm(h);
                        setSearchFocused(false);
                        navigate(`/search?q=${encodeURIComponent(h)}`);
                      }}
                      className="px-2.5 py-1 rounded-full bg-slate-100 active:bg-brand-50 text-slate-700 font-medium"
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-1 border-t border-slate-100 space-y-1.5">
              <div className="text-[10px] font-bold text-slate-400 px-1">热门搜索</div>
              <div className="flex flex-wrap gap-1.5">
                {['白咖啡', '榴莲', '零食', '家居', '校服', '数码'].map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSearchTerm(kw);
                      setSearchFocused(false);
                      navigate(`/search?q=${encodeURIComponent(kw)}`);
                    }}
                    className="px-2.5 py-1 rounded-full bg-brand-50/70 text-brand-700 font-medium active:bg-brand-100"
                  >
                    {kw}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          <div data-no-translate="true" className="flex items-center gap-2 pb-1">
            {[
              { id: 'zh', label: '中文' },
              { id: 'en', label: 'EN' },
              { id: 'ms', label: 'BM' },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLang(l.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  lang === l.id ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <Link
            to="/products"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t('allProducts')}
          </Link>
          <Link
            to="/categories"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t('categories')}
          </Link>
          {canAccessSourcing && (
            <Link
              to="/sourcing"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100"
            >
              选品库 · 商家进货
            </Link>
          )}
          {isAuthenticated ? (
            <>
              <Link
                to={dashboardPath}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-brand-600 bg-brand-50"
              >
                <User className="w-4 h-4" />
                <span>进入{role === 'buyer' ? '买家中心' : '管理后台'} ({ROLE_LABELS[role]})</span>
                {role === ROLES.MERCHANT && merchantInfo && (
                  <SellerBadge value={merchantInfo.seller_badge} size="xs" className="ml-auto" />
                )}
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
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/login?portal=buyer"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700"
                >
                  <User className="w-4 h-4 text-emerald-600" />
                  <span>{t('buyerLogin')}</span>
                </Link>
                <Link
                  to="/login?portal=merchant"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-brand-200 bg-brand-50 text-sm font-semibold text-brand-700"
                >
                  <Store className="w-4 h-4 text-brand-600" />
                  <span>{t('sellerLogin')}</span>
                </Link>
              </div>
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="block text-center py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold"
              >
                免费注册买家账号
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

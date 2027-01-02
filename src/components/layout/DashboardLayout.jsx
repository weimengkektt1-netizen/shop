import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut, Store, ShoppingBag, Bell, Package, Globe, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { DEFAULT_SITE_LOGO_URL, ROLE_DASHBOARD_HOME, ROLE_LABELS, ROLES } from '../../lib/constants.js';
import {
  isNotificationSoundEnabled,
  playNotificationChime,
  setNotificationSoundEnabled,
} from '../../lib/notificationSound.js';
import { fetchUnreadNotificationCount } from '../../services/notificationService.js';
import AutoTranslateScope from '../common/AutoTranslateScope.jsx';
import SellerBadge from '../common/SellerBadge.jsx';
import PushNotificationSettingsCard from '../notifications/PushNotificationSettingsCard.jsx';

const LANG_OPTIONS = [
  { id: 'zh', label: '中文' },
  { id: 'en', label: 'EN' },
  { id: 'ms', label: 'BM' },
];

function DashboardLangSwitcher({ lang, setLang }) {
  return (
    <div
      data-no-translate="true"
      aria-label="Language switcher"
      className="inline-flex items-center bg-slate-100 rounded-xl p-0.5 text-[11px] font-semibold border border-slate-200/80"
    >
      <Globe className="w-3.5 h-3.5 text-slate-400 mx-1.5 hidden sm:block shrink-0" />
      {LANG_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => setLang(opt.id)}
          className={`px-2 py-1 rounded-lg transition ${
            lang === opt.id
              ? 'bg-brand-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function DashboardSidebarContent({ title, navItems, onClose, onLogout }) {
  return (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-slate-200">
        <Link to="/" className="flex items-center gap-2.5">
          <img
            src={DEFAULT_SITE_LOGO_URL}
            alt="大马优品 MYYouPin"
            className="w-9 h-9 rounded-xl object-cover shadow-sm shrink-0"
          />
          <div>
            <div className="text-sm font-extrabold text-slate-900 leading-none">
              大马优品 <span className="text-brand-600">MYYouPin</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{title}</div>
          </div>
        </Link>
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {Icon && <Icon className="w-4 h-4 shrink-0" />}
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </div>

      <div className="p-4 border-t border-slate-200 space-y-2">
        <Link
          to="/"
          className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
        >
          <Store className="w-4 h-4" />
          返回商城首页
        </Link>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
        >
          <LogOut className="w-4 h-4" />
          退出当前账号
        </button>
      </div>
    </div>
  );
}

export default function DashboardLayout({ title, subtitle, navItems }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [pushBannerDismissed, setPushBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('myyoupin_push_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const { user, profile, merchantInfo, role, signOut } = useAuth();
  const { lang, setLang } = useLanguage();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user?.id) return;
    const refresh = () => {
      fetchUnreadNotificationCount(user.id).then(setUnreadCount).catch(() => {});
    };
    const onSoundChange = (e) => {
      setSoundEnabled(Boolean(e?.detail?.enabled ?? isNotificationSoundEnabled()));
    };
    refresh();
    window.addEventListener('myyoupin:notifications-updated', refresh);
    window.addEventListener('myyoupin:sound-setting-changed', onSoundChange);
    return () => {
      window.removeEventListener('myyoupin:notifications-updated', refresh);
      window.removeEventListener('myyoupin:sound-setting-changed', onSoundChange);
    };
  }, [user?.id]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setNotificationSoundEnabled(next);
    setSoundEnabled(next);
    if (next) {
      playNotificationChime('order', { force: true });
    }
  };

  const handleDismissPushBanner = () => {
    setPushBannerDismissed(true);
    try {
      sessionStorage.setItem('myyoupin_push_banner_dismissed', '1');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onAndroidBack = (e) => {
      e.preventDefault();
      setSidebarOpen(false);
    };
    window.addEventListener('myyoupin:android-back', onAndroidBack);
    return () => window.removeEventListener('myyoupin:android-back', onAndroidBack);
  }, [sidebarOpen]);

  const handleLogout = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  const notifPath = `${ROLE_DASHBOARD_HOME[role] || '/buyer'}/notifications`;
  const canAccessSourcing = [ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT].includes(role);

  return (
    <AutoTranslateScope className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <DashboardSidebarContent
          title={title}
          navItems={navItems}
          onClose={() => setSidebarOpen(false)}
          onLogout={handleLogout}
        />
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-xl z-10">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-3 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
            <DashboardSidebarContent
              title={title}
              navItems={navItems}
              onClose={() => setSidebarOpen(false)}
              onLogout={handleLogout}
            />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-3 sm:px-6 py-3 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0"
              aria-label="打开侧边栏"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-slate-900 leading-tight truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden sm:block text-xs text-slate-500 truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <DashboardLangSwitcher lang={lang} setLang={setLang} />
            {canAccessSourcing && (
              <Link
                to="/sourcing"
                aria-label="选品库"
                title="选品库"
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"
              >
                <Package className="h-4 w-4" />
                <span>选品库</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? '关闭通知提示音' : '开启通知提示音'}
              title={soundEnabled ? '提示音已开启（点击静音）' : '提示音已静音（点击开启）'}
              className={`p-2 rounded-xl transition ${
                soundEnabled
                  ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-400 hover:text-slate-600'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <Link
              to={notifPath}
              aria-label="消息通知"
              className="relative p-2 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-600 hover:text-brand-600 transition"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-900">
                {profile?.full_name || '已登录用户'}
              </div>
              <div className="text-[11px] text-slate-500 flex items-center justify-end gap-1.5 mt-0.5">
                {role === ROLES.MERCHANT && merchantInfo ? (
                  <SellerBadge value={merchantInfo.seller_badge} size="xs" />
                ) : (
                  <span>{ROLE_LABELS[role] || role}</span>
                )}
              </div>
            </div>
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.full_name || '头像'}
                className="w-8 h-8 rounded-xl object-cover border border-slate-200"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                {(profile?.full_name || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto min-w-0">
          {!pushBannerDismissed &&
            [ROLES.MERCHANT, ROLES.AGENT_ADMIN, ROLES.SUPER_ADMIN].includes(role) && (
              <PushNotificationSettingsCard compact onDismiss={handleDismissPushBanner} />
            )}
          <Outlet />
        </main>
      </div>
    </AutoTranslateScope>
  );
}

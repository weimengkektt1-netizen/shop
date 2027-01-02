import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, LayoutGrid, Package, ShoppingBag, ShoppingCart, User, Wallet } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { ROLE_DASHBOARD_HOME, ROLES } from '../../lib/constants.js';
import { nativeHaptic } from '../../lib/nativeApp.js';
import { shouldHideMobileBottomNav } from '../../lib/mobileNavUtils.js';

const prefetchedRoutes = new Set();

function prefetchRouteChunk(path) {
  if (!path || prefetchedRoutes.has(path)) return;
  prefetchedRoutes.add(path);
  try {
    if (path === '/categories') {
      import('../../pages/public/CategoriesPage.jsx').catch(() => {});
    } else if (path === '/products') {
      import('../../pages/public/ProductListPage.jsx').catch(() => {});
    } else if (path === '/cart') {
      import('../../pages/public/CartPage.jsx').catch(() => {});
    } else if (path === '/sourcing') {
      import('../../pages/sourcing/SourcingCatalogPage.jsx').catch(() => {});
    }
  } catch {
    // ignore prefetch errors
  }
}

export default function MobileBottomNav() {
  const { isAuthenticated, role } = useAuth();
  const { totalCount } = useCart();
  const location = useLocation();

  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const canAccessSourcing =
    isAuthenticated && [ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT].includes(role);
  const accountPath = isAuthenticated ? ROLE_DASHBOARD_HOME[role] || '/buyer' : '/login?portal=buyer';

  // Idle-prefetch core bottom-tab route chunks so tab switches feel instant like a native app
  useEffect(() => {
    const runPrefetch = () => {
      prefetchRouteChunk('/categories');
      prefetchRouteChunk(canAccessSourcing ? '/sourcing' : '/products');
      if (!isMerchantAccount) prefetchRouteChunk('/cart');
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(runPrefetch, { timeout: 2500 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(runPrefetch, 1200);
    return () => window.clearTimeout(timer);
  }, [canAccessSourcing, isMerchantAccount]);

  // Yield the bottom edge to ProductDetailPage's sticky purchase bar for buyers
  if (shouldHideMobileBottomNav(location.pathname, { isMerchantAccount })) {
    return null;
  }

  const items = [
    { to: '/', label: '首页', icon: Home, end: true },
    { to: '/categories', label: '分类', icon: LayoutGrid },
    canAccessSourcing
      ? { to: '/sourcing', label: '选品库', icon: Package }
      : { to: '/products', label: '逛好物', icon: ShoppingBag },
    isMerchantAccount
      ? { to: '/merchant/wallet', label: '资金钱包', icon: Wallet }
      : { to: '/cart', label: '购物车', icon: ShoppingCart, badge: totalCount },
    { to: accountPath, label: isAuthenticated ? '我的' : '登录', icon: User },
  ];

  const handleTabClick = (e, item) => {
    nativeHaptic('light');
    const targetPath = item.to.split('?')[0];
    const isSameRoute =
      item.end ? location.pathname === targetPath : location.pathname === targetPath;
    if (isSameRoute && window.scrollY > 24) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <nav
      aria-label="移动端底部导航"
      className="mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 pb-safe shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
    >
      <div className="grid grid-cols-5 h-14">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onTouchStart={() => prefetchRouteChunk(item.to)}
              onMouseEnter={() => prefetchRouteChunk(item.to)}
              onClick={(e) => handleTabClick(e, item)}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition active:scale-95 ${
                  isActive ? 'text-brand-600 font-semibold' : 'text-slate-500 active:text-slate-800'
                }`
              }
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center leading-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="leading-none">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

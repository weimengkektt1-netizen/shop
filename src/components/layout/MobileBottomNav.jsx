import { NavLink } from 'react-router-dom';
import { Home, LayoutGrid, Package, ShoppingBag, ShoppingCart, User, Wallet } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { ROLE_DASHBOARD_HOME, ROLES } from '../../lib/constants.js';
import { nativeHaptic } from '../../lib/nativeApp.js';

export default function MobileBottomNav() {
  const { isAuthenticated, role } = useAuth();
  const { totalCount } = useCart();

  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const canAccessSourcing =
    isAuthenticated && [ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT].includes(role);
  const accountPath = isAuthenticated ? ROLE_DASHBOARD_HOME[role] || '/buyer' : '/login?portal=buyer';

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
              onClick={() => nativeHaptic('light')}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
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

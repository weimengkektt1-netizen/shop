import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { ROLE_DASHBOARD_HOME } from '../../lib/constants.js';
import SupabaseNoticeBanner from '../common/SupabaseNoticeBanner.jsx';

export default function RoleGuard({ allowedRoles, children }) {
  const { loading, isAuthenticated, role, isSupabaseConfigured } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-4">
        <SupabaseNoticeBanner />
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
          为确保角色权限严格由服务端与 Supabase RLS 策略校验，未连接 Supabase 时不会绕过登录校验进入受保护控制台。
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-500 text-sm">
          <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
          <span>正在验证账号权限...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        state={{ from: `${location.pathname}${location.search}` }}
        replace
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    const fallback = ROLE_DASHBOARD_HOME[role] || '/';
    return <Navigate to={fallback} replace />;
  }

  return children;
}

import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight } from 'lucide-react';
import { loginWithEmail } from '../../services/authService.js';
import { supabase, isSupabaseConfigured } from '../../lib/supabase.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { ROLE_DASHBOARD_HOME, ROLES } from '../../lib/constants.js';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

const SAFE_RETURN_PREFIXES = [
  '/checkout',
  '/cart',
  '/products',
  '/stores',
  '/categories',
  '/buyer',
  '/payment',
  '/notifications',
  '/search',
  '/sourcing',
];

export default function BuyerLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, role, loading: authLoading, authError } = useAuth();
  const { t } = useLanguage();

  // 等 AuthContext 完成 profile 与角色水合后再安全跳转，避免 RoleGuard 竞态踢回 /login
  useEffect(() => {
    if (authLoading || !isAuthenticated || !role) return;
    const requestedFrom = location.state?.from;
    const isSafeReturn =
      typeof requestedFrom === 'string' &&
      SAFE_RETURN_PREFIXES.some((prefix) => requestedFrom.startsWith(prefix)) &&
      (!requestedFrom.startsWith('/sourcing') ||
        [ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT].includes(role));
    const target = isSafeReturn ? requestedFrom : ROLE_DASHBOARD_HOME[role] || '/';
    navigate(target, { replace: true });
  }, [authLoading, isAuthenticated, role, location.state, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isSupabaseConfigured) {
      setError('尚未配置 Supabase 环境变量，无法执行登录验证。');
      return;
    }

    setLoading(true);
    try {
      const { user } = await loginWithEmail({ email, password });
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, account_status')
        .eq('id', user.id)
        .single();

      if (profile?.account_status === 'suspended') {
        await supabase.auth.signOut();
        setError('该账号已被停用，请联系管理员。');
        return;
      }
      // 成功登录后由 AuthContext + useEffect 统一完成跳转
    } catch (err) {
      setError(err.message || '邮箱或密码不正确，请重试。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 space-y-5">
      <SupabaseNoticeBanner compact />

      <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-card space-y-6">
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900">{t('loginTitle')}</h1>
          <p className="text-xs text-slate-500">
            支持买家、商家、代理管理员及超级管理员账号安全登录
          </p>
        </div>

        {(error || authError) && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error || authError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              电子邮箱
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">登录密码</label>
              <Link
                to="/forgot-password"
                className="text-xs text-brand-600 hover:text-brand-700 font-medium"
              >
                忘记密码？
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入您的密码"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50"
          >
            {loading ? '正在验证身份...' : '立即登录'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
          还没有买家账号？{' '}
          <Link to="/register" className="text-brand-600 font-semibold hover:underline">
            免费注册买家账号
          </Link>
        </div>
      </div>
    </div>
  );
}

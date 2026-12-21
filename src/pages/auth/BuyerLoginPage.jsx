import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Mail, ArrowRight, User, Store } from 'lucide-react';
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
  const [searchParams, setSearchParams] = useSearchParams();
  const portalParam = searchParams.get('portal');
  const location = useLocation();
  const initialPortal =
    portalParam === 'merchant' ||
    portalParam === 'seller' ||
    (typeof location.state?.from === 'string' && location.state.from.startsWith('/sourcing'))
      ? 'merchant'
      : 'buyer';

  const [portal, setPortalState] = useState(initialPortal);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { isAuthenticated, role, loading: authLoading, authError } = useAuth();
  const { t } = useLanguage();

  useEffect(() => {
    const nextPortal = searchParams.get('portal');
    if (nextPortal === 'merchant' || nextPortal === 'seller') {
      setPortalState('merchant');
    } else if (nextPortal === 'buyer') {
      setPortalState('buyer');
    }
  }, [searchParams]);

  const handleSwitchPortal = (nextPortal) => {
    setPortalState(nextPortal);
    const next = new URLSearchParams(searchParams);
    next.set('portal', nextPortal);
    setSearchParams(next, { replace: true });
    setError('');
  };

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
      setError(err.message || '邮箱/手机号码或密码不正确，请重试。');
    } finally {
      setLoading(false);
    }
  };

  const isMerchantPortal = portal === 'merchant';

  return (
    <div className="max-w-md mx-auto px-4 py-12 space-y-5">
      <SupabaseNoticeBanner compact />

      <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-card space-y-6">
        {/* Independent Buyer / Seller Portal Tabs */}
        <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-100">
          <button
            type="button"
            onClick={() => handleSwitchPortal('buyer')}
            className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              !isMerchantPortal
                ? 'bg-white text-emerald-700 shadow-sm border border-emerald-100'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="w-4 h-4" />
            <span>{t('buyerLogin')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchPortal('merchant')}
            className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              isMerchantPortal
                ? 'bg-white text-brand-600 shadow-sm border border-brand-100'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>{t('sellerLogin')}</span>
          </button>
        </div>

        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900">
            {isMerchantPortal ? '卖家 / 商家工作台登录' : '买家账号登录'}
          </h1>
          <p className="text-xs text-slate-500">
            {isMerchantPortal
              ? '适用于入驻商家、代理管理员及平台管理员登录工作台与选品库'
              : '登录大马优品买家中心，畅享购物、领券、钱包支付与订单追踪'}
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
              {isMerchantPortal ? '商家 / 管理员邮箱或手机号码' : '买家邮箱或手机号码'}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com 或 012-3456789"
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
            className={`w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-semibold shadow-sm transition disabled:opacity-50 ${
              isMerchantPortal
                ? 'bg-brand-500 hover:bg-brand-600'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {loading
              ? '正在验证身份...'
              : isMerchantPortal
                ? '卖家登录工作台'
                : '买家立即登录'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
          {isMerchantPortal ? (
            <span>商家与代理账号由平台或所属代理管理员开通，如需入驻请联系在线客服。</span>
          ) : (
            <>
              还没有买家账号？{' '}
              <Link to="/register" className="text-emerald-600 font-semibold hover:underline">
                免费注册买家账号
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

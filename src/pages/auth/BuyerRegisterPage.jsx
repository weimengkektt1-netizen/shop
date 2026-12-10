import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Mail, Phone, Lock, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { registerBuyer } from '../../services/authService.js';
import { fetchPlatformSettings } from '../../services/catalogService.js';
import { isSupabaseConfigured } from '../../lib/supabase.js';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function BuyerRegisterPage() {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [allowSignup, setAllowSignup] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [autoSignedIn, setAutoSignedIn] = useState(false);

  useEffect(() => {
    fetchPlatformSettings()
      .then((s) => {
        if (s && s.allow_buyer_registration === false) setAllowSignup(false);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isSupabaseConfigured) {
      setError('尚未配置 Supabase 环境变量，无法完成账号注册。');
      return;
    }

    if (form.password.length < 8) {
      setError('密码长度至少需要 8 位字符。');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('两次输入的密码不一致。');
      return;
    }

    setLoading(true);
    try {
      // 不发送任何 role 字段；服务端触发器强制创建 buyer 账号
      const res = await registerBuyer({
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        password: form.password,
      });
      setAutoSignedIn(Boolean(res?.session));
      setSuccess(true);
    } catch (err) {
      setError(err.message || '注册失败，请检查输入信息后重试。');
    } finally {
      setLoading(false);
    }
  };

  if (!allowSignup) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-card space-y-3">
          <h1 className="text-xl font-bold text-slate-900">新用户注册暂未开放</h1>
          <p className="text-xs text-slate-500">
            平台当前已在系统设置中暂停公开买家自助注册，如有需要请联系平台客服或管理员。
          </p>
          <Link
            to="/login"
            className="inline-block px-5 py-2.5 rounded-xl bg-brand-500 text-white text-xs font-semibold"
          >
            返回登录
          </Link>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">买家账号注册成功</h1>
          <p className="text-sm text-slate-600">
            {autoSignedIn
              ? '您的账号已自动激活并登录，现在即可开始选购商品。'
              : '如果您的 Supabase 项目启用了邮箱验证，请前往邮箱点击验证链接后再登录。'}
          </p>
          <Link
            to={autoSignedIn ? '/buyer' : '/login'}
            className="inline-block px-6 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold"
          >
            {autoSignedIn ? '进入买家中心' : '前往登录'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12 space-y-5">
      <SupabaseNoticeBanner compact />

      <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-card space-y-5">
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900">注册买家账号</h1>
          <p className="text-xs text-slate-500">
            公开注册仅开放给普通买家；商家与代理账号仅由授权管理员后台开通
          </p>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2 text-[11px] text-slate-600">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            安全说明：此页面仅创建 <strong>Buyer（买家）</strong> 权限账号，所有身份与权限均由 Supabase 服务端触发器及 RLS 强制保护。
          </span>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">姓名 *</label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="例如：Lim Jia Hui"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">电子邮箱 *</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="buyer@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              马来西亚手机号码
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="例如：012-3456789"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              设置密码（至少 8 位）*
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="至少 8 位字符"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">确认密码 *</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={8}
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                placeholder="再次输入密码"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50"
          >
            {loading ? '正在创建买家账号...' : '立即注册买家账号'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
          已有账号？{' '}
          <Link to="/login" className="text-brand-600 font-semibold hover:underline">
            直接登录
          </Link>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, CheckCircle2 } from 'lucide-react';
import { updatePassword } from '../../services/authService.js';
import { isSupabaseConfigured, supabase } from '../../lib/supabase.js';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured) {
      setError('尚未配置 Supabase 环境变量。');
      return;
    }
    if (password.length < 8) {
      setError('新密码至少需要 8 位字符。');
      return;
    }
    if (password !== confirmPassword) {
      setError('两次输入的密码不一致。');
      return;
    }

    setLoading(true);
    try {
      await updatePassword(password);
      if (supabase) {
        await supabase.auth.signOut().catch(() => {});
      }
      setDone(true);
    } catch (err) {
      setError(err.message || '重置密码失败，请通过忘记密码重新获取邮件链接。');
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">新密码设置成功</h1>
          <p className="text-xs text-slate-600">
            请使用刚才设置的新密码重新登录您的账户。
          </p>
          <Link
            to="/login"
            className="inline-block px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
          >
            前往登录
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-card space-y-5">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">设置新密码</h1>
          <p className="text-xs text-slate-500">请输入您的新登录密码（至少 8 位字符）</p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">新密码</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">确认新密码</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
          >
            {loading ? '正在保存...' : '确认修改密码'}
          </button>
        </form>
      </div>
    </div>
  );
}

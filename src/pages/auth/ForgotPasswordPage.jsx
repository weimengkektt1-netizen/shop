import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, CheckCircle2 } from 'lucide-react';
import { sendPasswordReset } from '../../services/authService.js';
import { isSupabaseConfigured } from '../../lib/supabase.js';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured) {
      setError('尚未配置 Supabase 环境变量，无法发送密码重置邮件。');
      return;
    }

    setLoading(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err.message || '发送重置邮件失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 space-y-5">
      <SupabaseNoticeBanner compact />
      <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-card space-y-5">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">找回密码</h1>
          <p className="text-xs text-slate-500">输入您的注册邮箱，我们将发送密码重置链接</p>
        </div>

        {sent ? (
          <div className="text-center space-y-4 py-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <p className="text-sm text-slate-700">
              重置邮件已发送至 <strong>{email}</strong>，请查收邮箱并按提示重设密码。
            </p>
            <Link
              to="/login"
              className="inline-block px-5 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold"
            >
              返回登录
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                注册邮箱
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
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {loading ? '发送中...' : '发送密码重置邮件'}
            </button>
            <div className="text-center text-xs">
              <Link to="/login" className="text-slate-500 hover:text-slate-900">
                返回登录页面
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase.js';

export default function QuickLoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('正在通过专属安全通道为您一键登录...');

  useEffect(() => {
    let active = true;
    const token = (searchParams.get('token') || '').trim();

    async function runQuickLogin() {
      if (!isSupabaseConfigured || !supabase) {
        if (!active) return;
        setStatus('error');
        setMessage('系统尚未配置认证服务，请联系管理员。');
        return;
      }

      if (!token) {
        if (!active) return;
        setStatus('error');
        setMessage('专属登录链接缺少安全令牌，请确认链接是否完整。');
        return;
      }

      try {
        const { data, error } = await supabase.functions.invoke('magic-login', {
          body: { token },
        });

        if (error || !data?.token_hash) {
          let errMsg = data?.error || error?.message || '专属登录链接无效或已失效';
          try {
            if (error?.context && typeof error.context.json === 'function') {
              const body = await error.context.json();
              if (body?.error) errMsg = body.error;
            }
          } catch {
            // ignore parse error
          }
          throw new Error(errMsg);
        }

        // Clear any existing local session before activating the target account
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});

        const { error: otpError } = await supabase.auth.verifyOtp({
          token_hash: data.token_hash,
          type: 'magiclink',
        });

        if (otpError) {
          throw new Error(otpError.message || '安全凭证核验失败，请重试');
        }

        if (!active) return;
        setStatus('success');
        setMessage('一键登录成功，正在进入商家工作台...');

        const targetPath =
          typeof data.redirect_to === 'string' && data.redirect_to.startsWith('/')
            ? data.redirect_to
            : '/merchant';
        setTimeout(() => {
          navigate(targetPath, { replace: true });
        }, 500);
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setMessage(err.message || '一键登录失败，请联系管理员重新获取链接。');
      }
    }

    runQuickLogin();
    return () => {
      active = false;
    };
  }, [searchParams, navigate]);

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-card text-center space-y-4">
        {status === 'loading' && (
          <>
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">正在为您一键登录</h1>
            <p className="text-xs text-slate-500">{message}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">登录成功</h1>
            <p className="text-xs text-slate-500">{message}</p>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">无法完成一键登录</h1>
            <p className="text-xs text-rose-600">{message}</p>
            <div className="pt-2">
              <Link
                to="/login?portal=merchant"
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
              >
                前往普通登录页
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

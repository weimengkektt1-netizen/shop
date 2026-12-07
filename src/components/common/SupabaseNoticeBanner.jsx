import { AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase.js';

export default function SupabaseNoticeBanner({ compact = false }) {
  if (isSupabaseConfigured) return null;

  return (
    <div
      className={`bg-amber-50 border border-amber-200 text-amber-900 ${
        compact ? 'rounded-xl p-3 text-xs' : 'rounded-2xl p-4 text-sm'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">
            当前为前端预览模式（尚未连接 Supabase 后端）
          </div>
          <p className="text-amber-800 leading-relaxed">
            公开商城页面当前展示预览商品数据；账号登录、买家注册、购物车云端同步、下单结算及四大角色管理后台需要配置{' '}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">.env</code>{' '}
            （<code className="font-mono text-xs">VITE_SUPABASE_URL</code> 与{' '}
            <code className="font-mono text-xs">VITE_SUPABASE_ANON_KEY</code>）并执行{' '}
            <code className="font-mono text-xs">supabase/migrations</code> 脚本后正式启用。
          </p>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  CheckCircle2,
  Award,
  KeyRound,
  History,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import { updateBuyerProfile } from '../../services/buyerService.js';
import {
  TIER_META,
  deactivateOwnAccountViaRpc,
  fetchMyLoginLogs,
  fetchMyLoyaltyAccount,
  fetchMyLoyaltyTransactions,
  redeemLoyaltyPointsViaRpc,
} from '../../services/promotionLoyaltyService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';

export default function BuyerProfilePage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: '', phone: '', avatar_url: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Loyalty & Security
  const [loyalty, setLoyalty] = useState({ points_balance: 0, lifetime_points: 0, tier: 'bronze' });
  const [loyaltyTx, setLoyaltyTx] = useState([]);
  const [redeemPoints, setRedeemPoints] = useState(100);
  const [redeemMsg, setRedeemMsg] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [loginLogs, setLoginLogs] = useState([]);

  const loadAccountExtras = async () => {
    if (!user?.id) return;
    const [acc, txs, logs] = await Promise.all([
      fetchMyLoyaltyAccount(user.id).catch(() => null),
      fetchMyLoyaltyTransactions(user.id).catch(() => []),
      fetchMyLoginLogs(user.id).catch(() => []),
    ]);
    if (acc) setLoyalty(acc);
    setLoyaltyTx(txs || []);
    setLoginLogs(logs || []);
  };

  useEffect(() => {
    loadAccountExtras();
  }, [user?.id]);

  useEffect(() => {
    if (profile) {
      setForm({
        full_name: profile.full_name || '',
        phone: profile.phone || '',
        avatar_url: profile.avatar_url || '',
      });
    }
  }, [profile]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);
    try {
      await updateBuyerProfile(user.id, form);
      await refreshProfile();
      setMessage('个人资料已成功更新。');
    } catch (err) {
      setError(err.message || '保存失败，请重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <User className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">我的个人资料</h2>
              <p className="text-xs text-slate-500">{profile?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge value={profile?.role} type="role" />
            <StatusBadge value={profile?.account_status} type="account" />
          </div>
        </div>

        {message && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {message}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">姓名</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              马来西亚联系电话
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="例如：012-3456789"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              头像图片链接（选填）
            </label>
            <input
              type="url"
              value={form.avatar_url}
              onChange={(e) => setForm({ ...form, avatar_url: e.target.value })}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存个人资料'}
          </button>
        </form>
      </div>

      {/* Membership Tier & Loyalty Points */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">会员等级与积分中心</h3>
              <p className="text-xs text-slate-500">
                确认收货自动累计积分（100 积分可兑换 RM 1.00 钱包消费余额）
              </p>
            </div>
          </div>
          <span
            className={`px-3 py-1 rounded-full border text-xs font-bold ${
              (TIER_META[loyalty.tier] || TIER_META.bronze).color
            }`}
          >
            {(TIER_META[loyalty.tier] || TIER_META.bronze).label}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-4 rounded-xl">
          <div>
            <div className="text-slate-500">当前可用积分</div>
            <div className="text-lg font-extrabold text-brand-600">{loyalty.points_balance} 点</div>
          </div>
          <div>
            <div className="text-slate-500">累计成长积分</div>
            <div className="text-lg font-extrabold text-slate-900">{loyalty.lifetime_points} 点</div>
          </div>
          <div>
            <div className="text-slate-500">升级提示</div>
            <div className="text-xs font-semibold text-slate-700 mt-1">
              {(TIER_META[loyalty.tier] || TIER_META.bronze).nextAt
                ? `还差 ${Math.max(0, (TIER_META[loyalty.tier] || TIER_META.bronze).nextAt - loyalty.lifetime_points)} 点升级`
                : '已达最高白金等级'}
            </div>
          </div>
        </div>

        {redeemMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
            {redeemMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="number"
            min="100"
            step="100"
            value={redeemPoints}
            onChange={(e) => setRedeemPoints(Number(e.target.value))}
            className="w-32 px-3 py-2 rounded-xl border border-slate-200"
          />
          <button
            type="button"
            disabled={loyalty.points_balance < 100}
            onClick={async () => {
              setRedeemMsg('');
              try {
                const res = await redeemLoyaltyPointsViaRpc(redeemPoints);
                setRedeemMsg(`兑换成功！已充入 ${formatMYR(res.wallet_credited_myr)} 至您的钱包余额。`);
                await loadAccountExtras();
              } catch (err) {
                setRedeemMsg(err.message || '兑换失败');
              }
            }}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
          >
            兑换为钱包余额 ({formatMYR((redeemPoints || 0) / 100)})
          </button>
        </div>

        {loyaltyTx.length > 0 && (
          <div className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto">
            {loyaltyTx.map((tx) => (
              <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-700">{tx.reason}</span>
                <span className={tx.points_delta >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                  {tx.points_delta >= 0 ? `+${tx.points_delta}` : tx.points_delta}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Password & Security + Login History */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900">
          <KeyRound className="w-4 h-4 text-brand-500" /> 账户密码安全与最近登录记录
        </div>

        {pwMsg && (
          <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs">
            {pwMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-2 text-xs">
          <input
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="输入新密码（至少 8 位）"
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200"
          />
          <button
            type="button"
            onClick={async () => {
              setPwMsg('');
              if (newPassword.length < 8) {
                setPwMsg('新密码长度至少为 8 位字符。');
                return;
              }
              const { error: pwErr } = await supabase.auth.updateUser({ password: newPassword });
              if (pwErr) setPwMsg(pwErr.message || '修改密码失败');
              else {
                setNewPassword('');
                setPwMsg('登录密码已修改生效。');
              }
            }}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold"
          >
            修改登录密码
          </button>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="font-semibold text-slate-700 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-slate-400" /> 最近登录记录 ({loginLogs.length})
          </div>
          {loginLogs.length === 0 ? (
            <div className="text-slate-400">暂无登录日志</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-36 overflow-y-auto border border-slate-100 rounded-xl px-3">
              {loginLogs.map((l) => (
                <div key={l.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="truncate max-w-sm">{l.user_agent || 'Web Client'}</span>
                  <span className="shrink-0">{formatDateTimeMY(l.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {profile?.role === 'buyer' && (
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" /> 如需停用账户，请确保无未完结订单或资金纠纷
            </span>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('确定要停用并注销当前账号吗？停用后需联系管理员解封。')) return;
                await deactivateOwnAccountViaRpc('买家个人中心自助停用');
                await signOut();
                navigate('/', { replace: true });
              }}
              className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold"
            >
              申请停用账号
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

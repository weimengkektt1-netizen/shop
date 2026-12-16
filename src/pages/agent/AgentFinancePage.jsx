import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Percent,
  RefreshCw,
  Search,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import {
  fetchTeamMerchantTopups,
  fetchTeamMerchantWithdrawals,
  reviewTeamTopup,
  reviewTeamWithdrawal,
} from '../../services/agentService.js';
import { TOPUP_STATUS_LABELS, extractTopupProof } from '../../services/walletService.js';
import { fetchPaymentGatewayConfigs } from '../../services/financeService.js';
import { PAYMENT_METHODS } from '../../lib/constants.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';
import WalletCenterPanel from '../../components/wallet/WalletCenterPanel.jsx';
import OrderFinancialsPanel from '../../components/finance/OrderFinancialsPanel.jsx';

const VALID_TABS = new Set(['topups', 'withdrawals', 'wallet', 'settlements']);

export default function AgentFinancePage() {
  const { agentTeamInfo } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTabState] = useState(
    initialTab && VALID_TABS.has(initialTab) ? initialTab : 'topups'
  );
  const [commissionRule, setCommissionRule] = useState(null);
  const [topups, setTopups] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [gateways, setGateways] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [noteDrafts, setNoteDrafts] = useState({});
  const [previewProof, setPreviewProof] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab && VALID_TABS.has(qTab)) {
      setTabState(qTab);
    }
  }, [searchParams]);

  const setTab = (nextTab) => {
    setTabState(nextTab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const loadTeamReviews = async (silent = false) => {
    if (!agentTeamInfo?.id) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try {
      const [tList, wdList, gwList] = await Promise.all([
        fetchTeamMerchantTopups(agentTeamInfo.id),
        fetchTeamMerchantWithdrawals(agentTeamInfo.id),
        fetchPaymentGatewayConfigs().catch(() => []),
      ]);
      setTopups(tList);
      setWithdrawals(wdList);
      setGateways(gwList || []);
    } catch (err) {
      setError(err.message || '加载团队充值与提现审核列表失败');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadTeamReviews();
  }, [agentTeamInfo?.id]);

  useEffect(() => {
    if (!supabase || !agentTeamInfo?.id) return;
    supabase
      .from('commission_rules')
      .select('*')
      .eq('is_active', true)
      .or(`agent_team_id.eq.${agentTeamInfo.id},scope_type.eq.global`)
      .then(({ data }) => {
        const list = data || [];
        const teamRule = list.find((r) => r.agent_team_id === agentTeamInfo.id);
        const globalRule = list.find((r) => r.scope_type === 'global');
        setCommissionRule(teamRule || globalRule || null);
      })
      .catch(() => {});
  }, [agentTeamInfo?.id]);

  const gatewayMap = useMemo(
    () => Object.fromEntries(gateways.map((g) => [g.code, g])),
    [gateways]
  );

  const getGatewayLabel = (code) => {
    const g = gatewayMap[code];
    if (g?.display_name) return g.display_name;
    const pm = PAYMENT_METHODS.find((m) => m.id === code);
    return pm?.label || code;
  };

  const stats = useMemo(() => {
    const pendingTopups = topups.filter((t) => t.status === 'pending');
    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending');
    return {
      pendingTopupsCount: pendingTopups.length,
      pendingTopupsMYR: pendingTopups.reduce((s, t) => s + Number(t.amount_myr || 0), 0),
      pendingWithdrawalsCount: pendingWithdrawals.length,
      pendingWithdrawalsMYR: pendingWithdrawals.reduce((s, w) => s + Number(w.amount_myr || 0), 0),
    };
  }, [topups, withdrawals]);

  const filteredTopups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topups.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      const gw = gatewayMap[t.payment_method];
      const hay = [
        t.merchant?.store_name,
        t.userProfile?.full_name,
        t.userProfile?.email,
        t.reference_no,
        t.payment_method,
        gw?.display_name,
        gw?.bank_name,
        t.user_note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [topups, statusFilter, search, gatewayMap]);

  const filteredWithdrawals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (statusFilter !== 'all' && w.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        w.merchant?.store_name,
        w.userProfile?.full_name,
        w.userProfile?.email,
        w.bank_name,
        w.bank_account_no,
        w.bank_holder_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [withdrawals, statusFilter, search]);

  const handleReviewTopup = async (topupId, decision, amountMYR) => {
    if (
      !window.confirm(
        decision === 'approved'
          ? `确认审核通过该本团队商家的 ${formatMYR(amountMYR)} 充值申请并立即入账进货钱包？`
          : `确定要驳回该笔 ${formatMYR(amountMYR)} 充值申请吗？`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setProcessingId(topupId);
    try {
      await reviewTeamTopup(topupId, decision, noteDrafts[topupId] || '');
      setNotice(
        decision === 'approved'
          ? '已审核通过团队商家充值申请，资金已入账其进货充值钱包。'
          : '已驳回该充值申请。'
      );
      await loadTeamReviews(true);
    } catch (err) {
      setError(err.message || '处理团队充值申请失败');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReviewWithdrawal = async (wdId, decision, amountMYR) => {
    if (
      !window.confirm(
        decision === 'approved'
          ? `确认已完成打款并核销该笔 ${formatMYR(amountMYR)} 提现冻结资金？`
          : `确定驳回该笔 ${formatMYR(amountMYR)} 提现并将资金退回商家可提现收益钱包？`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    setProcessingId(wdId);
    try {
      await reviewTeamWithdrawal(wdId, decision, noteDrafts[wdId] || '');
      setNotice(
        decision === 'approved'
          ? '已确认团队商家提现打款并核销冻结资金。'
          : '已驳回该提现申请，资金已退回商家卖货收益钱包。'
      );
      await loadTeamReviews(true);
    } catch (err) {
      setError(err.message || '处理团队提现申请失败');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-600" />
            团队财务与充值 / 提现审核中心
          </h2>
          <p className="text-xs text-slate-500">
            审核本团队旗下商家的进货充值与卖货收益提现申请（严格团队隔离，不可审核本人申请），并管理代理佣金钱包
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadTeamReviews(false)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 刷新审核数据
        </button>
      </div>

      {commissionRule && (
        <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
          <div className="flex items-center gap-2 font-bold">
            <Percent className="w-4 h-4 text-indigo-600" />
            当前生效分佣规则（{commissionRule.scope_type === 'agent_team' ? '本团队专属' : '平台默认'}）
          </div>
          <div className="flex items-center gap-4">
            <span>
              代理佣金比例：<strong>{Number(commissionRule.agent_commission_pct || 0)}%</strong>
            </span>
            <span>
              平台抽佣比例：<strong>{Number(commissionRule.platform_commission_pct || 0)}%</strong>
            </span>
          </div>
        </div>
      )}

      {/* Pending Review Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setTab('topups')}
          className="text-left bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-4 shadow-card transition"
        >
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ArrowDownCircle className="w-4 h-4 text-emerald-600" /> 本团队待审充值申请（进货钱包）
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            {stats.pendingTopupsCount} 笔 · {formatMYR(stats.pendingTopupsMYR)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            累计记录 {topups.length} 笔 · 仅限本团队旗下商家
          </div>
        </button>
        <button
          type="button"
          onClick={() => setTab('withdrawals')}
          className="text-left bg-white border border-slate-200 hover:border-purple-300 rounded-2xl p-4 shadow-card transition"
        >
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ArrowUpCircle className="w-4 h-4 text-purple-600" /> 本团队待审提现申请（卖货收益）
          </div>
          <div className="text-2xl font-extrabold text-purple-700 mt-1">
            {stats.pendingWithdrawalsCount} 笔 · {formatMYR(stats.pendingWithdrawalsMYR)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            累计记录 {withdrawals.length} 笔 · 仅限本团队旗下商家
          </div>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          {
            id: 'topups',
            label: `团队充值审核 (${stats.pendingTopupsCount} 待审)`,
          },
          {
            id: 'withdrawals',
            label: `团队提现审核 (${stats.pendingWithdrawalsCount} 待审)`,
          },
          { id: 'wallet', label: '我的代理双钱包' },
          { id: 'settlements', label: '团队订单分账明细' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-full text-xs font-semibold border transition ${
              tab === item.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {(tab === 'topups' || tab === 'withdrawals') && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-card grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'topups'
                  ? '搜索团队店铺名、商家姓名、邮箱、参考号或渠道...'
                  : '搜索团队店铺名、商家姓名、银行名称、账号或户名...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:border-brand-500 outline-none"
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">全部审核状态</option>
              <option value="pending">待审核</option>
              <option value="approved">已通过 / 已打款</option>
              <option value="rejected">已驳回</option>
            </select>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
        </div>
      )}

      {tab === 'topups' ? (
        loading ? (
          <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
            <div className="overflow-x-auto text-xs">
              {filteredTopups.length === 0 ? (
                <div className="p-10 text-center text-slate-500">
                  暂无本团队商家的充值申请记录
                </div>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="px-4 py-3">团队商家</th>
                      <th className="px-4 py-3">充值金额</th>
                      <th className="px-4 py-3">付款方式 / 凭证截图与参考号</th>
                      <th className="px-4 py-3">申请时间</th>
                      <th className="px-4 py-3">状态</th>
                      <th className="px-4 py-3 text-right">审核操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTopups.map((t) => {
                      const { proofUrl, cleanNote } = extractTopupProof(t);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">
                              {t.merchant?.store_name || t.userProfile?.full_name || '团队商家'}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {t.userProfile?.full_name ? `${t.userProfile.full_name} · ` : ''}
                              {t.userProfile?.email}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-extrabold text-brand-600 text-sm">
                            {formatMYR(t.amount_myr)}
                          </td>
                          <td className="px-4 py-3 space-y-1">
                            <div className="font-semibold text-slate-800">
                              {getGatewayLabel(t.payment_method)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono">{t.reference_no || '无参考号'}</span>
                              {cleanNote ? ` · ${cleanNote}` : ''}
                            </div>
                            {proofUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewProof({
                                    url: proofUrl,
                                    title: `充值转账截图 · ${t.merchant?.store_name || t.userProfile?.full_name || '商家'} · ${formatMYR(t.amount_myr)}`,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 text-[11px] font-semibold"
                              >
                                <img
                                  src={proofUrl}
                                  alt="充值凭证"
                                  className="w-7 h-7 rounded object-cover border border-brand-200"
                                />
                                <span>查看转账截图</span>
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {formatDateTimeMY(t.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full border font-medium ${
                                t.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : t.status === 'rejected'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {TOPUP_STATUS_LABELS[t.status] || t.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {t.status === 'pending' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="text"
                                  placeholder="审核备注"
                                  value={noteDrafts[t.id] || ''}
                                  onChange={(e) =>
                                    setNoteDrafts({ ...noteDrafts, [t.id]: e.target.value })
                                  }
                                  className="w-28 px-2 py-1 rounded-lg border border-slate-200"
                                />
                                <button
                                  type="button"
                                  disabled={processingId === t.id}
                                  onClick={() => handleReviewTopup(t.id, 'approved', t.amount_myr)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> 通过入账
                                </button>
                                <button
                                  type="button"
                                  disabled={processingId === t.id}
                                  onClick={() => handleReviewTopup(t.id, 'rejected', t.amount_myr)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" /> 驳回
                                </button>
                              </div>
                            ) : (
                              <span className="text-slate-400">{t.admin_note || '已归档'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )
      ) : tab === 'withdrawals' ? (
        loading ? (
          <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
            <div className="overflow-x-auto text-xs">
              {filteredWithdrawals.length === 0 ? (
                <div className="p-10 text-center text-slate-500">
                  暂无本团队商家的提现申请记录
                </div>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="px-4 py-3">团队商家</th>
                      <th className="px-4 py-3">提现金额</th>
                      <th className="px-4 py-3">收款银行信息</th>
                      <th className="px-4 py-3">申请时间</th>
                      <th className="px-4 py-3">状态</th>
                      <th className="px-4 py-3 text-right">审核操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredWithdrawals.map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {w.merchant?.store_name || w.userProfile?.full_name || '团队商家'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {w.userProfile?.full_name ? `${w.userProfile.full_name} · ` : ''}
                            {w.userProfile?.email}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-extrabold text-purple-700 text-sm">
                          {formatMYR(w.amount_myr)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">{w.bank_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {w.bank_account_no} · {w.bank_holder_name}
                          </div>
                          {w.user_note && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              备注：{w.user_note}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {formatDateTimeMY(w.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full border font-medium ${
                              w.status === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : w.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {w.status === 'approved'
                              ? '已打款'
                              : w.status === 'rejected'
                                ? '已驳回退回'
                                : '待审核打款'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {w.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="打款单号/备注"
                                value={noteDrafts[w.id] || ''}
                                onChange={(e) =>
                                  setNoteDrafts({ ...noteDrafts, [w.id]: e.target.value })
                                }
                                className="w-28 px-2 py-1 rounded-lg border border-slate-200"
                              />
                              <button
                                type="button"
                                disabled={processingId === w.id}
                                onClick={() =>
                                  handleReviewWithdrawal(w.id, 'approved', w.amount_myr)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> 确认打款
                              </button>
                              <button
                                type="button"
                                disabled={processingId === w.id}
                                onClick={() =>
                                  handleReviewWithdrawal(w.id, 'rejected', w.amount_myr)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" /> 驳回退回
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">{w.admin_note || '已归档'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )
      ) : tab === 'wallet' ? (
        <WalletCenterPanel
          title="代理团队双钱包与佣金提现"
          subtitle="实时查看独立核算的代理佣金收益钱包（支持银行提现）与充值备用钱包（不可提现）"
          mode="agent"
        />
      ) : agentTeamInfo?.id ? (
        <div className="space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">团队订单分账与佣金明细</h3>
            <p className="text-xs text-slate-500">
              佣金比例由平台管理员配置，严格按真实付款与已送达订单独立核算，不含模拟销量
            </p>
          </div>
          <OrderFinancialsPanel role="agent_admin" agentTeamId={agentTeamInfo.id} />
        </div>
      ) : null}

      {/* Topup Slip Lightbox */}
      {previewProof && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewProof(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900 truncate">{previewProof.title}</div>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 rounded-2xl p-2 border border-slate-200 max-h-[70vh] overflow-auto flex items-center justify-center">
              <img
                src={previewProof.url}
                alt={previewProof.title}
                className="max-w-full max-h-[65vh] object-contain rounded-xl"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={previewProof.url}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                在新标签页打开原图
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

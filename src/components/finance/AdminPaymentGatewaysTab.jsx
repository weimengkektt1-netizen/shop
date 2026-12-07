import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  fetchPaymentGatewayConfigs,
  updatePaymentGatewayConfigAdmin,
} from '../../services/financeService.js';

export default function AdminPaymentGatewaysTab() {
  const { user } = useAuth();
  const [gateways, setGateways] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [savingCode, setSavingCode] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchPaymentGatewayConfigs();
      setGateways(list);
      const map = {};
      list.forEach((g) => {
        map[g.code] = { ...g };
      });
      setDrafts(map);
    } catch (err) {
      setError(err.message || '加载支付通道配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (code) => {
    setSavingCode(code);
    setError('');
    setNotice('');
    try {
      await updatePaymentGatewayConfigAdmin(code, drafts[code], user?.id);
      setNotice(`已更新支付通道 ${code.toUpperCase()} 配置。`);
      await load();
    } catch (err) {
      setError(err.message || '保存失败');
    } finally {
      setSavingCode('');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-2xl bg-slate-900 text-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <KeyRound className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-white">马来西亚支付网关架构与密钥状态管理</div>
            <p className="text-slate-300 mt-0.5">
              站内钱包与货到付款已就绪；外部网关（FPX / DuitNow / TNG / GrabPay / Boost / Card）需在 Edge Function 配置真实商户 API 密钥与 Webhook Secret 后方可自动回调入账，未配置前统一进入真实待核验流程。
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 刷新
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">支付通道</th>
                  <th className="px-4 py-3">启用状态</th>
                  <th className="px-4 py-3">网关接入状态</th>
                  <th className="px-4 py-3">服务商 / 收款指引</th>
                  <th className="px-4 py-3 text-right">保存</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gateways.map((g) => {
                  const d = drafts[g.code] || g;
                  return (
                    <tr key={g.code}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{g.display_name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{g.code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(d.is_enabled)}
                            onChange={(e) =>
                              setDrafts({
                                ...drafts,
                                [g.code]: { ...d, is_enabled: e.target.checked },
                              })
                            }
                            className="rounded text-brand-500"
                          />
                          <span>{d.is_enabled ? '结账页启用' : '已隐藏'}</span>
                        </label>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border font-medium ${
                            d.gateway_configured
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {d.gateway_configured ? '已配置就绪' : '待配置 API 密钥'}
                        </span>
                      </td>
                      <td className="px-4 py-3 space-y-1.5 min-w-[260px]">
                        <input
                          type="text"
                          value={d.provider_name || ''}
                          onChange={(e) =>
                            setDrafts({
                              ...drafts,
                              [g.code]: { ...d, provider_name: e.target.value },
                            })
                          }
                          placeholder="服务商名称"
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200"
                        />
                        <input
                          type="text"
                          value={d.instructions || ''}
                          onChange={(e) =>
                            setDrafts({
                              ...drafts,
                              [g.code]: { ...d, instructions: e.target.value },
                            })
                          }
                          placeholder="银行账号或付款指引"
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200"
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={savingCode === g.code}
                          onClick={() => handleSave(g.code)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-50"
                        >
                          {savingCode === g.code ? '保存中...' : '保存'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

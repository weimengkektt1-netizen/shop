import { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  KeyRound,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  createCustomBankGatewayAdmin,
  deletePaymentGatewayAdmin,
  fetchPaymentGatewayConfigs,
  updatePaymentGatewayConfigAdmin,
  uploadPaymentAssetFile,
} from '../../services/financeService.js';

const EMPTY_NEW_BANK = {
  display_name: '',
  bank_name: '',
  account_number: '',
  account_holder: '',
  qr_code_url: '',
  instructions: '',
};

export default function AdminPaymentGatewaysTab() {
  const { user } = useAuth();
  const [gateways, setGateways] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [savingCode, setSavingCode] = useState('');
  const [uploadingCode, setUploadingCode] = useState('');
  const [showAddBank, setShowAddBank] = useState(false);
  const [newBank, setNewBank] = useState(EMPTY_NEW_BANK);
  const [creatingBank, setCreatingBank] = useState(false);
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
      setNotice(`已更新支付通道 ${drafts[code]?.display_name || code.toUpperCase()} 配置。`);
      await load();
    } catch (err) {
      setError(err.message || '保存失败');
    } finally {
      setSavingCode('');
    }
  };

  const handleUploadQrForRow = async (code, file) => {
    if (!file || !user?.id) return;
    setUploadingCode(code);
    setError('');
    try {
      const url = await uploadPaymentAssetFile(user.id, file, `qr-${code}`);
      if (code === '__new__') {
        setNewBank((b) => ({ ...b, qr_code_url: url }));
      } else {
        setDrafts((prev) => ({
          ...prev,
          [code]: {
            ...(prev[code] || {}),
            qr_code_url: url,
            gateway_configured: true,
          },
        }));
      }
      setNotice('收款二维码图片上传成功，请记得点击保存。');
    } catch (err) {
      setError(err.message || '上传收款二维码失败');
    } finally {
      setUploadingCode('');
    }
  };

  const handleCreateBank = async (e) => {
    e.preventDefault();
    setCreatingBank(true);
    setError('');
    setNotice('');
    try {
      const created = await createCustomBankGatewayAdmin(newBank, user?.id);
      setNewBank(EMPTY_NEW_BANK);
      setShowAddBank(false);
      setNotice(`已新增银行收款方式「${created.display_name}」，购物车结账与资金钱包充值均可同步选用并上传转账截图！`);
      await load();
    } catch (err) {
      setError(err.message || '新增银行收款方式失败');
    } finally {
      setCreatingBank(false);
    }
  };

  const handleDeleteGateway = async (g) => {
    if (
      !window.confirm(
        `确定要彻底删除支付方式「${g.display_name}」吗？删除后买家结账页将不再显示该选项。`
      )
    ) {
      return;
    }
    setError('');
    setNotice('');
    try {
      await deletePaymentGatewayAdmin(g.code);
      setNotice(`已删除支付方式「${g.display_name}」。`);
      await load();
    } catch (err) {
      setError(err.message || '删除支付方式失败');
    }
  };

  const supportsBankFields = (g) =>
    g.category === 'manual_bank' ||
    g.is_custom ||
    g.code === 'bank_transfer' ||
    g.code === 'duitnow';

  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-2xl bg-slate-900 text-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <KeyRound className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-white">马来西亚支付网关架构与自定义银行收款配置</div>
            <p className="text-slate-300 mt-0.5">
              可随时新增「银行转账 / 二维码收款」选项，填入银行名称、户口号码、收款人姓名并上传收款二维码；已启用的支付方式将同步生效于「购物车结账」与「资金钱包充值」，用户可查看收款信息并上传转账截图给管理员审核入账。
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddBank((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddBank ? '收起表单' : '新增银行/二维码收款'}
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
        </div>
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

      {/* Create Custom Bank Transfer / QR Payment Option */}
      {showAddBank && (
        <form
          onSubmit={handleCreateBank}
          className="bg-white border border-brand-200 rounded-2xl p-5 shadow-card space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-brand-500" />
              新增银行转账 / 扫码收款选项
            </h3>
            <span className="text-[11px] text-slate-500">
              保存后立即显示在结账支付列表中
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                银行名称 *
              </label>
              <input
                type="text"
                required
                value={newBank.bank_name}
                onChange={(e) => setNewBank({ ...newBank, bank_name: e.target.value })}
                placeholder="例如：Maybank / Public Bank / CIMB"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                银行户口号码 *
              </label>
              <input
                type="text"
                required
                value={newBank.account_number}
                onChange={(e) => setNewBank({ ...newBank, account_number: e.target.value })}
                placeholder="例如：5140 1122 3344"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                收款人名字 *
              </label>
              <input
                type="text"
                required
                value={newBank.account_holder}
                onChange={(e) => setNewBank({ ...newBank, account_holder: e.target.value })}
                placeholder="例如：MYYOUPIN TRADING SDN BHD"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                结账页显示名称（选填）
              </label>
              <input
                type="text"
                value={newBank.display_name}
                onChange={(e) => setNewBank({ ...newBank, display_name: e.target.value })}
                placeholder="留空默认显示：银行名称 银行转账 / 扫码付款"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                收款二维码图片（上传或粘贴链接）
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-brand-500" />
                  {uploadingCode === '__new__' ? '上传中...' : '上传二维码截图'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingCode === '__new__'}
                    onChange={(e) => handleUploadQrForRow('__new__', e.target.files?.[0])}
                  />
                </label>
                <input
                  type="url"
                  value={newBank.qr_code_url}
                  onChange={(e) => setNewBank({ ...newBank, qr_code_url: e.target.value })}
                  placeholder="https://...（支持 DuitNow / 银行收款码截图链接）"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200"
                />
                {newBank.qr_code_url && (
                  <img
                    src={newBank.qr_code_url}
                    alt="QR Preview"
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                  />
                )}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">
                买家付款说明 / 转账备注提示（选填）
              </label>
              <input
                type="text"
                value={newBank.instructions}
                onChange={(e) => setNewBank({ ...newBank, instructions: e.target.value })}
                placeholder="例如：转账备注请填写订单号后6位，并上传清晰转账截图凭证供财务审核"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setShowAddBank(false);
                setNewBank(EMPTY_NEW_BANK);
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={creatingBank}
              className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
            >
              {creatingBank ? '保存中...' : '保存并启用此收款方式'}
            </button>
          </div>
        </form>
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
                  <th className="px-4 py-3">服务商 / 银行户口与收款二维码配置</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gateways.map((g) => {
                  const d = drafts[g.code] || g;
                  const showBankInputs = supportsBankFields(g);
                  return (
                    <tr key={g.code} className="align-top">
                      <td className="px-4 py-3 space-y-1">
                        <input
                          type="text"
                          value={d.display_name || ''}
                          onChange={(e) =>
                            setDrafts({
                              ...drafts,
                              [g.code]: { ...d, display_name: e.target.value },
                            })
                          }
                          className="font-bold text-slate-900 px-2 py-1 rounded-lg border border-slate-200 w-40"
                        />
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono text-slate-400">{g.code}</span>
                          {g.is_custom && (
                            <span className="px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 text-[10px]">
                              自定义银行
                            </span>
                          )}
                        </div>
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
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(d.gateway_configured)}
                            onChange={(e) =>
                              setDrafts({
                                ...drafts,
                                [g.code]: { ...d, gateway_configured: e.target.checked },
                              })
                            }
                            className="rounded text-emerald-600"
                          />
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full border font-medium ${
                              d.gateway_configured
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {d.gateway_configured ? '已配置就绪' : '待配置 / 人工审核'}
                          </span>
                        </label>
                      </td>
                      <td className="px-3 py-3 space-y-2 min-w-[260px]">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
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
                            placeholder="付款指引"
                            className="w-full px-2.5 py-1 rounded-lg border border-slate-200"
                          />
                        </div>

                        {showBankInputs && (
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                              <input
                                type="text"
                                value={d.bank_name || ''}
                                onChange={(e) =>
                                  setDrafts({
                                    ...drafts,
                                    [g.code]: { ...d, bank_name: e.target.value },
                                  })
                                }
                                placeholder="银行名称"
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white"
                              />
                              <input
                                type="text"
                                value={d.account_number || ''}
                                onChange={(e) =>
                                  setDrafts({
                                    ...drafts,
                                    [g.code]: { ...d, account_number: e.target.value },
                                  })
                                }
                                placeholder="银行户口号码"
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-mono"
                              />
                              <input
                                type="text"
                                value={d.account_holder || ''}
                                onChange={(e) =>
                                  setDrafts({
                                    ...drafts,
                                    [g.code]: { ...d, account_holder: e.target.value },
                                  })
                                }
                                placeholder="收款人名字"
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer">
                                <QrCode className="w-3.5 h-3.5 text-brand-500" />
                                {uploadingCode === g.code ? '上传中...' : '上传二维码'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  disabled={uploadingCode === g.code}
                                  onChange={(e) => {
                                    handleUploadQrForRow(g.code, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <input
                                type="url"
                                value={d.qr_code_url || ''}
                                onChange={(e) =>
                                  setDrafts({
                                    ...drafts,
                                    [g.code]: { ...d, qr_code_url: e.target.value },
                                  })
                                }
                                placeholder="收款二维码图片 URL"
                                className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white"
                              />
                              {d.qr_code_url && (
                                <div className="inline-flex items-center gap-1">
                                  <a
                                    href={d.qr_code_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="点击查看收款二维码原图"
                                  >
                                    <img
                                      src={d.qr_code_url}
                                      alt="收款码"
                                      className="w-8 h-8 rounded object-cover border border-slate-200"
                                    />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDrafts({
                                        ...drafts,
                                        [g.code]: { ...d, qr_code_url: '' },
                                      })
                                    }
                                    className="text-[11px] text-rose-600 hover:underline font-medium"
                                  >
                                    清除二维码
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingCode === g.code}
                            onClick={() => handleSave(g.code)}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-50"
                          >
                            {savingCode === g.code ? '保存中...' : '保存'}
                          </button>
                          {g.code !== 'wallet' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteGateway(g)}
                              title="删除该支付方式"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> 删除
                            </button>
                          )}
                        </div>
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

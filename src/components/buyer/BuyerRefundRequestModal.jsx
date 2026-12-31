import { useState } from 'react';
import { ImagePlus, ShieldAlert, X } from 'lucide-react';
import {
  AFTER_SALES_REASONS,
  submitAfterSalesRequest,
  uploadAfterSalesEvidence,
} from '../../services/afterSalesService.js';
import { formatMYR } from '../../lib/formatters.js';

export default function BuyerRefundRequestModal({ order, userId, onClose, onSubmitted }) {
  const [reasonCategory, setReasonCategory] = useState(AFTER_SALES_REASONS[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(String(order?.total_myr ?? ''));
  const [evidenceUrls, setEvidenceUrls] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!order) return null;

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;
    setUploading(true);
    setError('');
    try {
      const url = await uploadAfterSalesEvidence(userId, file);
      setEvidenceUrls((prev) => [...prev, url]);
    } catch (err) {
      setError(err.message || '凭证图片上传失败');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 2) {
      setError('请填写具体的申请退款理由，方便平台管理员审核。');
      return;
    }
    const numericAmount = Number(amount || order.total_myr);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > Number(order.total_myr)) {
      setError(`申请退款金额需大于 RM 0.00 且不超过订单实付总额 ${formatMYR(order.total_myr)}。`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitAfterSalesRequest({
        orderId: order.id,
        requestType: 'refund_only',
        reason: reasonCategory,
        description: trimmedDesc,
        requestedAmountMYR: numericAmount,
        evidenceUrls,
        directToAdmin: true,
      });
      onSubmitted?.(res);
    } catch (err) {
      setError(err.message || '提交退款申请失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">申请订单退款</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                订单号 {order.order_number} · 店铺 {order.merchants?.store_name || '-'} · 实付{' '}
                <strong className="text-brand-600">{formatMYR(order.total_myr)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭退款弹窗"
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-sky-800 leading-relaxed">
          提交后将直接进入<strong>平台管理员审核队列</strong>。审核通过后，退款金额将自动退回至您的商城钱包余额。
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">退款原因分类 *</label>
            <select
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-brand-500"
            >
              {AFTER_SALES_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              申请退款金额 (上限 {formatMYR(order.total_myr)}) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={order.total_myr}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            退款详细理由（必填，供管理员审核）*
          </label>
          <textarea
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="请详细说明申请退款的具体理由，例如拍错规格、长期未发货、商品问题等..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
            <ImagePlus className="w-3.5 h-3.5" />
            {uploading ? '上传中...' : '上传凭证截图（选填）'}
            <input
              type="file"
              accept="image/*"
              onChange={handleUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>
          {evidenceUrls.map((u, idx) => (
            <img
              key={idx}
              src={u}
              alt="退款凭证"
              className="w-10 h-10 rounded-lg object-cover border border-slate-200"
            />
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting || uploading}
            className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
          >
            {submitting ? '提交中...' : '提交给管理员审核'}
          </button>
        </div>
      </form>
    </div>
  );
}

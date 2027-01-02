import { assertSupabaseConfigured } from '../lib/supabase.js';
import { validateMediaUpload } from '../lib/uploadValidation.js';
import { compressImageForUpload } from '../lib/imageCompression.js';

export const AFTER_SALES_TYPE_LABELS = {
  refund_only: '仅退款（未收到货 / 协商退款）',
  return_refund: '退货退款（寄回商品退全款或部分款）',
  exchange: '申请换货（补发/换发新件）',
};

export const AFTER_SALES_STATUS_LABELS = {
  pending_merchant: '待商家审核',
  approved_return: '商家同意退货（等待退款）',
  disputed_admin: '待管理员审核',
  resolved_refunded: '已退款至钱包',
  resolved_exchanged: '已同意换货完成',
  resolved_rejected: '申请已驳回',
  cancelled: '买家已撤销',
};

export const AFTER_SALES_REASONS = [
  '拍错了 / 计划有变不想买了',
  '逾期未发货 / 物流停滞',
  '商品破损 / 运输损坏',
  '商品与描述/规格不符',
  '漏发 / 少发件数',
  '功能故障 / 质量瑕疵',
  '其他退款原因',
];

export async function uploadAfterSalesEvidence(userId, file) {
  const client = assertSupabaseConfigured();
  const preparedFile = await compressImageForUpload(file, { maxDimension: 1280, quality: 0.82 });
  const { ext, isVideo } = validateMediaUpload(preparedFile);
  if (isVideo) throw new Error('售后凭证图片请上传 JPG/PNG/WebP/GIF 格式');
  const path = `${userId}/after-sales/rma-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await client.storage
    .from('payment-proofs')
    .upload(path, preparedFile, { upsert: true, contentType: preparedFile.type });
  if (error) throw error;
  const { data } = client.storage.from('payment-proofs').getPublicUrl(path);
  return data.publicUrl;
}

export async function submitAfterSalesRequest({
  orderId,
  requestType,
  reason,
  description = '',
  requestedAmountMYR,
  evidenceUrls = [],
  directToAdmin = true,
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('submit_after_sales_request', {
    p_order_id: orderId,
    p_request_type: requestType,
    p_reason: reason,
    p_description: description,
    p_requested_amount_myr:
      requestedAmountMYR != null ? Number(requestedAmountMYR) : null,
    p_evidence_urls: evidenceUrls,
    p_direct_to_admin: directToAdmin,
  });
  if (error) throw error;
  return data;
}

const AFTER_SALES_SELECT = `
  *,
  orders ( id, order_number, total_myr, order_status, payment_status, created_at ),
  merchants ( id, store_name, slug ),
  profiles:buyer_id ( id, full_name, email, phone )
`;

export async function fetchBuyerAfterSales(buyerId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('after_sales_requests')
    .select(AFTER_SALES_SELECT)
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

const MERCHANT_AFTER_SALES_SELECT = `
  *,
  orders ( id, order_number, total_myr, order_status, payment_status, created_at ),
  merchants ( id, store_name, slug ),
  profiles:buyer_id ( id, full_name )
`;

export async function fetchMerchantAfterSales(merchantId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('after_sales_requests')
    .select(MERCHANT_AFTER_SALES_SELECT)
    .eq('merchant_id', merchantId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchAgentAfterSales(agentTeamId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('after_sales_requests')
    .select(AFTER_SALES_SELECT)
    .eq('agent_team_id', agentTeamId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchAllAfterSalesAdmin(statusFilter = 'all') {
  const client = assertSupabaseConfigured();
  let query = client
    .from('after_sales_requests')
    .select(AFTER_SALES_SELECT)
    .order('created_at', { ascending: false });
  if (statusFilter && statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function merchantReviewAfterSales({
  requestId,
  decision,
  note = '',
  approvedAmountMYR = null,
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('merchant_review_after_sales', {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note,
    p_approved_amount_myr:
      approvedAmountMYR != null ? Number(approvedAmountMYR) : null,
  });
  if (error) throw error;
  return data;
}

export async function buyerEscalateAfterSales(requestId, note = '') {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('buyer_escalate_after_sales', {
    p_request_id: requestId,
    p_note: note,
  });
  if (error) throw error;
  return data;
}

export async function buyerCancelAfterSales(requestId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('buyer_cancel_after_sales', {
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

export async function adminResolveAfterSales({
  requestId,
  decision,
  note = '',
  refundAmountMYR = null,
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_resolve_after_sales', {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note,
    p_refund_amount_myr:
      refundAmountMYR != null ? Number(refundAmountMYR) : null,
  });
  if (error) throw error;
  return data;
}

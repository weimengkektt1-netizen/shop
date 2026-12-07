import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

async function verifyHmacSha256(secret: string, rawBody: string, providedSig: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const expectedHex = [...new Uint8Array(sigBuf)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return expectedHex === providedSig.toLowerCase().trim();
}

/**
 * Payment Gateway Webhook Receiver (FPX / Billplz / Stripe / ToyyibPay ready).
 * Fails closed when PAYMENT_WEBHOOK_SECRET is not configured — never trusts unverified payment callbacks.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET') ?? '';
    if (!webhookSecret) {
      return jsonResponse(
        {
          error: 'PAYMENT_WEBHOOK_SECRET 尚未配置，支付回调接口已安全拒绝请求（等待管理员填入正式网关密钥）',
        },
        503
      );
    }

    const rawBody = await req.text();
    const signature = req.headers.get('x-signature') ?? '';
    const valid = await verifyHmacSha256(webhookSecret, rawBody, signature);
    if (!valid) {
      return jsonResponse({ error: '无效的网关签名 (HMAC-SHA256 验证失败)' }, 401);
    }

    const payload = JSON.parse(rawBody);
    const paymentRef = String(payload.payment_ref ?? '').trim();
    const gatewayTxId = String(payload.gateway_tx_id ?? '').trim();
    const paidAmount = Number(payload.amount_myr ?? 0);
    const gatewayStatus = String(payload.status ?? '').toLowerCase();

    if (!paymentRef) {
      return jsonResponse({ error: '缺少 payment_ref' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: tx, error: txErr } = await adminClient
      .from('payment_transactions')
      .select('*')
      .eq('payment_ref', paymentRef)
      .single();

    if (txErr || !tx) {
      return jsonResponse({ error: '支付流水不存在' }, 404);
    }

    if (tx.status === 'paid') {
      return jsonResponse({ success: true, already_paid: true });
    }

    if (gatewayStatus !== 'paid' || Math.abs(Number(tx.amount_myr) - paidAmount) > 0.01) {
      await adminClient
        .from('payment_transactions')
        .update({
          status: 'failed',
          gateway_tx_id: gatewayTxId,
          failure_reason: '网关回报金额或支付状态未匹配',
          webhook_payload: payload,
        })
        .eq('id', tx.id);
      return jsonResponse({ success: false, status: 'failed' }, 400);
    }

    await adminClient
      .from('payment_transactions')
      .update({
        status: 'paid',
        gateway_tx_id: gatewayTxId,
        verified_at: new Date().toISOString(),
        webhook_payload: payload,
      })
      .eq('id', tx.id);

    for (const orderId of tx.order_ids || []) {
      await adminClient
        .from('orders')
        .update({ payment_status: 'paid', order_status: 'paid' })
        .eq('id', orderId)
        .eq('order_status', 'pending');
      await adminClient.rpc('sync_order_financial_record', { p_order_id: orderId });
    }

    return jsonResponse({ success: true, payment_ref: paymentRef, status: 'paid' });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : '处理支付回调失败' },
      500
    );
  }
});

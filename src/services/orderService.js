import { assertSupabaseConfigured } from '../lib/supabase.js';

/**
 * 调用 PostgreSQL 事务性 RPC `place_order`：
 * 1. 按商家拆分订单
 * 2. 服务端实时读取商品价格、校验并扣减库存
 * 3. 若有优惠券，服务端原子校验门槛、限额并计算抵扣
 * 4. 根据收货州属（西马/东马）与平台设置计算运费
 * 5. 清空已结算的购物车商品
 */
export async function placeOrderViaRpc({
  addressId,
  shippingSnapshot,
  paymentMethod,
  notes,
  voucherCode,
  idempotencyKey = null,
  courierCode = 'poslaju',
  cartItemIds = null,
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('place_order', {
    p_address_id: addressId || null,
    p_shipping_snapshot: shippingSnapshot,
    p_payment_method: paymentMethod,
    p_notes: notes || '',
    p_voucher_code: voucherCode?.trim() || null,
    p_idempotency_key: idempotencyKey || null,
    p_courier_code: courierCode || 'poslaju',
    p_cart_item_ids: cartItemIds && cartItemIds.length > 0 ? cartItemIds : null,
  });
  if (error) throw error;
  return data;
}

export async function cancelBuyerOrderViaRpc(orderId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('cancel_buyer_order', {
    p_order_id: orderId,
  });
  if (error) throw error;
  return data;
}

export async function confirmBuyerDeliveryViaRpc(orderId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('confirm_buyer_delivery', {
    p_order_id: orderId,
  });
  if (error) throw error;
  return data;
}

export async function fetchBuyerOrders(buyerId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('orders')
    .select(
      `
      *,
      merchants ( id, store_name, slug, state ),
      order_items ( id, product_name_snapshot, variant_id, variant_label, unit_price_myr, quantity, line_total_myr, product_id )
    `
    )
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchBuyerOrderById(buyerId, orderId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('orders')
    .select(
      `
      *,
      merchants ( id, store_name, slug, state, city ),
      order_items (
        *,
        products ( id, slug )
      )
    `
    )
    .eq('id', orderId)
    .eq('buyer_id', buyerId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchPaymentTransactionForOrder(orderId) {
  const client = assertSupabaseConfigured();
  if (!orderId) return null;
  const { data, error } = await client
    .from('payment_transactions')
    .select('*')
    .contains('order_ids', [orderId])
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw error;
  const rows = data || [];
  if (rows.length === 0) return null;
  return (
    rows.find((r) => ['paid', 'awaiting_verification', 'pending'].includes(r.status)) ||
    rows[0]
  );
}

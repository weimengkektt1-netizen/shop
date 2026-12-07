import { assertSupabaseConfigured } from '../lib/supabase.js';

/**
 * 调用 PostgreSQL 事务性 RPC `place_order`：
 * 1. 按商家拆分订单
 * 2. 服务端实时读取商品价格、校验并扣减库存
 * 3. 根据收货州属（西马/东马）与平台设置计算运费
 * 4. 清空当前买家购物车
 */
export async function placeOrderViaRpc({ addressId, shippingSnapshot, paymentMethod, notes }) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('place_order', {
    p_address_id: addressId || null,
    p_shipping_snapshot: shippingSnapshot,
    p_payment_method: paymentMethod,
    p_notes: notes || '',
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
      order_items ( id, product_name_snapshot, unit_price_myr, quantity, line_total_myr, product_id )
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
      order_items ( * )
    `
    )
    .eq('id', orderId)
    .eq('buyer_id', buyerId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export async function fetchProductReviews(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return [];
  const { data, error } = await supabase
    .from('product_reviews')
    .select(
      `
      *,
      profiles:buyer_id ( id, full_name, avatar_url )
    `
    )
    .eq('product_id', productId)
    .eq('is_visible', true)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function fetchBuyerReviewableOrdersForProduct(buyerId, productId) {
  if (!isSupabaseConfigured || !supabase || !buyerId || !productId) return [];
  const { data: orders, error: oErr } = await supabase
    .from('orders')
    .select('id, order_number, created_at, order_items!inner(product_id)')
    .eq('buyer_id', buyerId)
    .neq('order_status', 'cancelled')
    .eq('order_items.product_id', productId);

  if (oErr) throw oErr;
  if (!orders || orders.length === 0) return [];

  const { data: existingReviews } = await supabase
    .from('product_reviews')
    .select('order_id')
    .eq('buyer_id', buyerId)
    .eq('product_id', productId);

  const reviewedIds = new Set((existingReviews || []).map((r) => r.order_id));
  return orders.filter((o) => !reviewedIds.has(o.id));
}

export async function submitProductReview({ productId, orderId, buyerId, rating, comment }) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_reviews')
    .insert({
      product_id: productId,
      order_id: orderId,
      buyer_id: buyerId,
      rating: Number(rating),
      comment: comment?.trim() || '',
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchMerchantReviews(merchantId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_reviews')
    .select(
      `
      *,
      profiles:buyer_id ( id, full_name, email ),
      products:product_id ( id, name, slug )
    `
    )
    .eq('merchant_id', merchantId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function replyToProductReview(reviewId, merchantReply) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_reviews')
    .update({
      merchant_reply: merchantReply.trim(),
    })
    .eq('id', reviewId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

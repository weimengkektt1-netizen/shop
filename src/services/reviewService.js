import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';
import { validateMediaUpload } from '../lib/uploadValidation.js';

export async function fetchProductReviews(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return [];
  const { data, error } = await supabase
    .from('product_reviews')
    .select(
      `
      *,
      profiles:buyer_id ( id, full_name, avatar_url ),
      review_helpful_votes ( user_id )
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

export async function uploadReviewMedia(userId, file) {
  const client = assertSupabaseConfigured();
  const { ext, isVideo } = validateMediaUpload(file);
  const path = `${userId}/review-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await client.storage
    .from('merchant-assets')
    .upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  const { data } = client.storage.from('merchant-assets').getPublicUrl(path);
  return { url: data.publicUrl, type: isVideo ? 'video' : 'image' };
}

export async function submitProductReview({
  productId,
  orderId,
  buyerId,
  rating,
  comment,
  mediaUrls = [],
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_reviews')
    .insert({
      product_id: productId,
      order_id: orderId,
      buyer_id: buyerId,
      rating: Number(rating),
      comment: comment?.trim() || '',
      media_urls: mediaUrls,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function submitFollowUpReview(reviewId, followUpComment) {
  const client = assertSupabaseConfigured();
  const text = followUpComment?.trim();
  if (!text) throw new Error('请输入追评内容');
  const { data, error } = await client
    .from('product_reviews')
    .update({
      follow_up_comment: text,
      follow_up_at: new Date().toISOString(),
    })
    .eq('id', reviewId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function toggleReviewHelpful(reviewId, userId, currentlyVoted) {
  const client = assertSupabaseConfigured();
  if (currentlyVoted) {
    const { error } = await client
      .from('review_helpful_votes')
      .delete()
      .eq('review_id', reviewId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }
  const { error } = await client
    .from('review_helpful_votes')
    .insert({ review_id: reviewId, user_id: userId });
  if (error && error.code !== '23505') throw error;
  return true;
}

export async function reportProductReview(reviewId, reporterId, reason = '广告或不当内容') {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('review_reports')
    .insert({ review_id: reviewId, reporter_id: reporterId, reason });
  if (error) {
    if (error.code === '23505') throw new Error('您已举报过该条评价，平台将尽快核查');
    throw error;
  }
  return true;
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

export async function generateTestProductReview(productId, { rating = null, comment = null } = {}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('generate_test_product_review', {
    p_product_id: productId,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw error;
  return data;
}

export async function clearTestProductReviews(productId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('clear_test_product_reviews', {
    p_product_id: productId,
  });
  if (error) throw error;
  return data;
}

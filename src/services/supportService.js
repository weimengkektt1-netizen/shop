import { assertSupabaseConfigured } from '../lib/supabase.js';
import { validateMediaUpload } from '../lib/uploadValidation.js';
import { compressImageForUpload } from '../lib/imageCompression.js';
import { buildProductInquiryMessage } from '../lib/chatProductCard.js';

export const SUPPORT_TOPICS = [
  '订单与物流咨询',
  '商品规格与库存咨询',
  'FPX / 电子钱包付款问题',
  '退换货与售后服务',
  '账号与商家入驻咨询',
];

export const SUPPORT_STATUS_LABELS = {
  open: '处理中',
  resolved: '已解决',
  closed: '已关闭',
};

export const CONVERSATION_TYPE_LABELS = {
  buyer_admin: '买家 ↔ 平台官方客服',
  buyer_merchant: '买家 ↔ 店铺客服',
  merchant_agent: '商家 ↔ 代理团队负责人',
  agent_admin: '代理团队 ↔ 平台总部',
};

export async function fetchMyConversations(userId, viewerRole = 'buyer', extraScope = {}) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('support_conversations')
    .select(
      `
      *,
      merchants:merchant_id ( id, store_name, slug ),
      agent_teams:agent_team_id ( id, name ),
      profiles:buyer_id ( id, full_name, email, role ),
      support_messages ( id, sender_id, sender_role, is_read )
    `
    )
    .order('last_message_at', { ascending: false });

  if (viewerRole === 'buyer') {
    query = query.or(`buyer_id.eq.${userId},initiator_id.eq.${userId}`);
  } else if (viewerRole === 'merchant' && extraScope?.merchantId) {
    query = query.or(`initiator_id.eq.${userId},merchant_id.eq.${extraScope.merchantId}`);
  } else if (viewerRole === 'agent_admin' && extraScope?.agentTeamId) {
    query = query.or(`initiator_id.eq.${userId},agent_team_id.eq.${extraScope.agentTeamId}`);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((c) => ({
    ...c,
    unreadCount: (c.support_messages || []).filter(
      (m) => m.sender_id !== userId && !m.is_read
    ).length,
  }));
}

export async function createSupportConversation(
  buyerId,
  subject,
  firstMessage,
  options = {}
) {
  const client = assertSupabaseConfigured();
  const cleanSubject = subject?.trim() || '在线客服咨询';
  const cleanBody = firstMessage.trim();
  if (!cleanBody) {
    throw new Error('请输入您想咨询的内容');
  }

  const {
    conversationType = 'buyer_admin',
    merchantId = null,
    agentTeamId = null,
  } = options;

  const { data: conv, error: convErr } = await client
    .from('support_conversations')
    .insert({
      buyer_id: buyerId,
      initiator_id: buyerId,
      conversation_type: conversationType,
      merchant_id: merchantId,
      agent_team_id: agentTeamId,
      subject: cleanSubject,
      status: 'open',
      last_message_preview: cleanBody.slice(0, 120),
    })
    .select()
    .single();

  if (convErr) throw convErr;

  const { error: msgErr } = await client.from('support_messages').insert({
    conversation_id: conv.id,
    sender_id: buyerId,
    body: cleanBody,
  });

  if (msgErr) throw msgErr;
  return conv;
}

export async function sendProductInquiryToMerchant({
  buyerId,
  merchantId,
  product,
  introText = '你好，我想询问这款商品的详情。',
}) {
  const client = assertSupabaseConfigured();
  if (!buyerId) throw new Error('请先登录后再询问商品');
  if (!merchantId) throw new Error('未找到该商品所属商家');
  if (!product?.name) throw new Error('商品信息不完整');

  const messageBody = buildProductInquiryMessage(product, introText);

  // Reuse an existing open buyer-merchant conversation with the same store if available
  const { data: existingList, error: findErr } = await client
    .from('support_conversations')
    .select('*')
    .eq('conversation_type', 'buyer_merchant')
    .eq('merchant_id', merchantId)
    .eq('status', 'open')
    .or(`buyer_id.eq.${buyerId},initiator_id.eq.${buyerId}`)
    .order('last_message_at', { ascending: false })
    .limit(1);

  if (findErr) throw findErr;

  const existingConv = existingList?.[0] || null;
  if (existingConv) {
    await sendSupportMessage(existingConv.id, buyerId, messageBody);
    return existingConv;
  }

  const subject = `商品咨询：${String(product.name).trim().slice(0, 60)}`;
  return createSupportConversation(buyerId, subject, messageBody, {
    conversationType: 'buyer_merchant',
    merchantId,
  });
}

export async function fetchAllSupportConversationsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('support_conversations')
    .select(
      `
      *,
      merchants:merchant_id ( id, store_name, slug ),
      agent_teams:agent_team_id ( id, name ),
      profiles:buyer_id ( id, full_name, email, phone, role ),
      support_messages ( id, sender_role, is_read )
    `
    )
    .order('last_message_at', { ascending: false });

  if (error) throw error;
  return (data || []).map((c) => ({
    ...c,
    unreadCount: (c.support_messages || []).filter(
      (m) => m.sender_role !== 'super_admin' && !m.is_read
    ).length,
  }));
}

export async function fetchConversationMessages(conversationId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('support_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function uploadSupportAttachment(userId, file) {
  const client = assertSupabaseConfigured();
  const preparedFile = await compressImageForUpload(file, { maxDimension: 1280, quality: 0.82 });
  const { ext, isVideo } = validateMediaUpload(preparedFile);
  if (isVideo) throw new Error('客服聊天暂仅支持发送图片附件（JPG/PNG/WebP/GIF）');
  const path = `${userId}/support/chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await client.storage
    .from('payment-proofs')
    .upload(path, preparedFile, { upsert: true, contentType: preparedFile.type });
  if (error) throw error;
  const { data } = client.storage.from('payment-proofs').getPublicUrl(path);
  return data.publicUrl;
}

export async function sendSupportMessage(
  conversationId,
  senderId,
  body,
  attachmentUrl = null,
  options = {}
) {
  const client = assertSupabaseConfigured();
  const cleanBody = String(body || '').trim();
  if (!cleanBody && !attachmentUrl) return null;

  const insertPayload = {
    conversation_id: conversationId,
    sender_id: senderId,
    body: cleanBody || '[图片消息]',
    attachment_url: attachmentUrl || null,
  };
  if (options?.senderRole) {
    insertPayload.sender_role = options.senderRole;
  }

  const { data, error } = await client
    .from('support_messages')
    .insert(insertPayload)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateConversationStatus(conversationId, status) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('support_conversations')
    .update({ status })
    .eq('id', conversationId);
  if (error) throw error;
}

export async function markIncomingMessagesRead(
  conversationId,
  viewerIsAdmin = false,
  viewerUserId = null
) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('support_messages')
    .update({ is_read: true })
    .eq('conversation_id', conversationId)
    .eq('is_read', false);

  if (viewerUserId) {
    query = query.neq('sender_id', viewerUserId);
  } else if (viewerIsAdmin) {
    query = query.neq('sender_role', 'super_admin');
  } else {
    query = query.eq('sender_role', 'super_admin');
  }

  const { error } = await query;
  if (error) throw error;
}

export async function fetchMerchantStoreProductsForChat(merchantId) {
  if (!merchantId) return [];
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('products')
    .select(
      `
      id,
      name,
      slug,
      sku,
      price_myr,
      stock_qty,
      weight_grams,
      status,
      product_images ( image_url, is_primary, sort_order ),
      product_variants ( id, option_name, option_value, price_myr, stock_qty, image_url, is_active )
    `
    )
    .eq('merchant_id', merchantId)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((p) => {
    const sortedImages = [...(p.product_images || [])].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || (a.sort_order || 0) - (b.sort_order || 0)
    );
    const activeVariants = (p.product_variants || []).filter((v) => v.is_active !== false);
    return {
      ...p,
      primary_image: sortedImages[0]?.image_url || '',
      active_variants: activeVariants,
    };
  });
}

export async function fetchConversationPriceOffers(conversationId) {
  if (!conversationId) return [];
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('chat_price_offers')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchChatPriceOfferById(offerId) {
  if (!offerId) return null;
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('chat_price_offers')
    .select(
      `
      *,
      merchants:merchant_id ( id, store_name, slug, status ),
      products:product_id ( id, name, slug, price_myr, stock_qty, weight_grams, status )
    `
    )
    .eq('id', offerId)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function createChatPriceOffer({
  conversationId,
  productId,
  variantId = null,
  quantity = 1,
  offeredUnitPriceMYR,
  note = '',
  asMerchant = false,
  addressId = null,
  shippingSnapshot = {},
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('create_chat_price_offer', {
    p_conversation_id: conversationId,
    p_product_id: productId,
    p_variant_id: variantId || null,
    p_quantity: Math.floor(Number(quantity)),
    p_offered_unit_price_myr: Number(offeredUnitPriceMYR),
    p_note: String(note || '').trim(),
    p_as_merchant: Boolean(asMerchant),
    p_address_id: addressId || null,
    p_shipping_snapshot: shippingSnapshot || {},
  });
  if (error) throw error;
  return data;
}

export async function buyerPayAndFreezeOffer({
  offerId,
  addressId = null,
  shippingSnapshot = {},
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('buyer_pay_and_freeze_offer', {
    p_offer_id: offerId,
    p_address_id: addressId || null,
    p_shipping_snapshot: shippingSnapshot || {},
  });
  if (error) throw error;
  return data;
}

export async function respondChatPriceOffer({
  offerId,
  action,
  asMerchant = false,
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('respond_chat_price_offer', {
    p_offer_id: offerId,
    p_action: action,
    p_as_merchant: Boolean(asMerchant),
  });
  if (error) throw error;
  return data;
}

export async function placeNegotiatedOfferOrder({
  offerId,
  addressId = null,
  shippingSnapshot,
  paymentMethod = 'fpx',
  notes = '',
  idempotencyKey = null,
  courierCode = 'poslaju',
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('place_negotiated_offer_order', {
    p_offer_id: offerId,
    p_address_id: addressId,
    p_shipping_snapshot: shippingSnapshot,
    p_payment_method: paymentMethod,
    p_notes: notes,
    p_idempotency_key: idempotencyKey,
    p_courier_code: courierCode,
  });
  if (error) throw error;
  return data;
}

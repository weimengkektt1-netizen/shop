import { assertSupabaseConfigured } from '../lib/supabase.js';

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

export async function fetchMyConversations(buyerId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('support_conversations')
    .select(
      `
      *,
      support_messages ( id, sender_id, sender_role, is_read )
    `
    )
    .eq('buyer_id', buyerId)
    .order('last_message_at', { ascending: false });

  if (error) throw error;
  return (data || []).map((c) => ({
    ...c,
    unreadCount: (c.support_messages || []).filter(
      (m) => m.sender_role === 'super_admin' && !m.is_read
    ).length,
  }));
}

export async function createSupportConversation(buyerId, subject, firstMessage) {
  const client = assertSupabaseConfigured();
  const cleanSubject = subject?.trim() || '在线客服咨询';
  const cleanBody = firstMessage.trim();
  if (!cleanBody) {
    throw new Error('请输入您想咨询的内容');
  }

  const { data: conv, error: convErr } = await client
    .from('support_conversations')
    .insert({
      buyer_id: buyerId,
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

export async function fetchAllSupportConversationsAdmin() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('support_conversations')
    .select(
      `
      *,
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

export async function sendSupportMessage(conversationId, senderId, body) {
  const client = assertSupabaseConfigured();
  const cleanBody = body.trim();
  if (!cleanBody) return null;

  const { data, error } = await client
    .from('support_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      body: cleanBody,
    })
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

export async function markIncomingMessagesRead(conversationId, viewerIsAdmin) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('support_messages')
    .update({ is_read: true })
    .eq('conversation_id', conversationId)
    .eq('is_read', false);

  if (viewerIsAdmin) {
    query = query.neq('sender_role', 'super_admin');
  } else {
    query = query.eq('sender_role', 'super_admin');
  }

  const { error } = await query;
  if (error) throw error;
}

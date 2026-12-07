import { assertSupabaseConfigured } from '../lib/supabase.js';

export const NOTIFICATION_CATEGORY_LABELS = {
  order: '订单进度',
  payment: '支付通知',
  after_sales: '售后维权',
  wallet: '钱包资金',
  announcement: '平台公告',
  support: '客服消息',
  system: '系统消息',
};

export async function fetchMyNotifications(userId, limit = 50) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchUnreadNotificationCount(userId) {
  const client = assertSupabaseConfigured();
  const { count, error } = await client
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_id', userId)
    .eq('is_read', false);
  if (error) throw error;
  return count || 0;
}

export async function markNotificationRead(notificationId) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export async function adminBroadcastNotification({
  targetRole = 'all',
  title,
  body,
  linkUrl = '',
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('admin_broadcast_notification', {
    p_target_role: targetRole,
    p_title: title,
    p_body: body,
    p_link_url: linkUrl,
  });
  if (error) throw error;
  return data;
}

export async function agentBroadcastTeamNotification({
  title,
  body,
  linkUrl = '/merchant/notifications',
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.rpc('agent_broadcast_team_notification', {
    p_title: title,
    p_body: body,
    p_link_url: linkUrl,
  });
  if (error) throw error;
  return data;
}

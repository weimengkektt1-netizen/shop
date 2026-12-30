import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-push-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function authenticateCaller(
  req: Request,
  supabaseUrl: string,
  anonKey: string,
  serviceRoleKey: string
) {
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) {
    return { error: '未登录或会话已过期', status: 401 as const };
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('id, role, account_status, email, full_name')
    .eq('id', user.id)
    .single();
  if (profileError || !profile) {
    return { error: '未找到操作者账号档案', status: 403 as const };
  }
  if (profile.account_status !== 'active') {
    return { error: '当前账号已被停用', status: 403 as const };
  }
  return { adminClient, caller: profile, status: 200 as const };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: '仅支持 POST 请求' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:cs@myyoupin.com';
    const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';

    if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
      return jsonResponse({ error: 'Web Push 服务端密钥尚未配置完成' }, 500);
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const payload = await req.json().catch(() => ({}));
    const incomingSecret = req.headers.get('x-push-secret') ?? '';
    const isInternalWebhook = Boolean(webhookSecret && timingSafeEqual(incomingSecret, webhookSecret));

    let adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    let recipientId = '';
    let title = '';
    let body = '';
    let linkUrl = '/';
    let category = 'system';
    let notificationId = '';

    if (isInternalWebhook) {
      recipientId = String(payload?.recipient_id || '').trim();
      title = String(payload?.title || '大马优品新消息').trim();
      body = String(payload?.body || '').trim();
      linkUrl = String(payload?.link_url || '/').trim() || '/';
      category = String(payload?.category || 'system').trim();
      notificationId = String(payload?.notification_id || '').trim();

      if (!recipientId) {
        return jsonResponse({ error: '缺少 recipient_id' }, 400);
      }
    } else if (payload?.action === 'test') {
      const authResult = await authenticateCaller(req, supabaseUrl, anonKey, serviceRoleKey);
      if ('error' in authResult) {
        return jsonResponse({ error: authResult.error }, authResult.status);
      }
      adminClient = authResult.adminClient;
      recipientId = authResult.caller.id;
      title = '大马优品 · 手机推送测试成功';
      body = '当有新订单或买家咨询店铺客服时，您的手机将像这样即时弹窗提醒。';
      linkUrl =
        authResult.caller.role === 'merchant'
          ? '/merchant/notifications'
          : authResult.caller.role === 'super_admin'
            ? '/admin/notifications'
            : authResult.caller.role === 'agent_admin'
              ? '/agent/notifications'
              : '/buyer/notifications';
      category = 'system';
      notificationId = `test-${Date.now()}`;
    } else {
      return jsonResponse({ error: '未授权的推送请求' }, 401);
    }

    const { data: subs, error: subsErr } = await adminClient
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', recipientId)
      .eq('is_active', true);

    if (subsErr) {
      throw subsErr;
    }

    if (!subs || subs.length === 0) {
      return jsonResponse({
        success: true,
        sent: 0,
        failed: 0,
        message: '当前账号暂无已订阅的推送设备',
      });
    }

    const pushMessage = JSON.stringify({
      notification_id: notificationId,
      category,
      title,
      body,
      link_url: linkUrl,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      timestamp: Date.now(),
    });

    let sent = 0;
    let failed = 0;
    let deactivated = 0;

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            pushMessage,
            { TTL: 86400, urgency: 'high' }
          );
          sent += 1;
          await adminClient
            .from('push_subscriptions')
            .update({ last_success_at: new Date().toISOString(), last_error: '' })
            .eq('id', sub.id);
        } catch (err) {
          failed += 1;
          const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
          const errMsg = String((err as Error)?.message || err || 'Push failed').slice(0, 240);
          if (statusCode === 404 || statusCode === 410) {
            deactivated += 1;
            await adminClient
              .from('push_subscriptions')
              .update({ is_active: false, last_error: `Expired (${statusCode})` })
              .eq('id', sub.id);
          } else {
            await adminClient
              .from('push_subscriptions')
              .update({ last_error: errMsg })
              .eq('id', sub.id);
          }
        }
      })
    );

    return jsonResponse({
      success: true,
      sent,
      failed,
      deactivated,
      total: subs.length,
    });
  } catch (err) {
    return jsonResponse(
      { error: (err as Error)?.message || '发送 Web Push 通知失败' },
      500
    );
  }
});

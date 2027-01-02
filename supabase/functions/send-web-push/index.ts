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

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getFcmAccessToken(serviceAccountJson: string): Promise<{
  projectId: string;
  accessToken: string;
} | null> {
  if (!serviceAccountJson.trim()) return null;
  const sa = JSON.parse(serviceAccountJson) as {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };
  if (!sa.project_id || !sa.client_email || !sa.private_key) return null;

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const keyDer = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyDer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const now = Math.floor(Date.now() / 1000);
  const jwtHeader = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const jwtClaim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${jwtHeader}.${jwtClaim}`;
  const sigBuf = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(sigBuf))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`FCM OAuth token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) return null;
  return { projectId: sa.project_id, accessToken: tokenJson.access_token };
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
    const fcmServiceAccountJson = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') ?? '';

    const hasWebPushVapid = Boolean(vapidPublicKey && vapidPrivateKey);
    const hasFcmConfig = Boolean(fcmServiceAccountJson.trim());

    if (!supabaseUrl || !serviceRoleKey || (!hasWebPushVapid && !hasFcmConfig)) {
      return jsonResponse({ error: '推送服务端密钥尚未配置完成（需至少配置 VAPID 或 FCM_SERVICE_ACCOUNT_JSON）' }, 500);
    }

    if (hasWebPushVapid) {
      webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    }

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

    const [subsRes, androidRes] = await Promise.all([
      adminClient
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('user_id', recipientId)
        .eq('is_active', true),
      adminClient
        .from('android_push_tokens')
        .select('id, fcm_token')
        .eq('user_id', recipientId)
        .eq('is_active', true),
    ]);

    if (subsRes.error && androidRes.error) {
      throw subsRes.error;
    }

    const webSubs = subsRes.error ? [] : subsRes.data || [];
    const fcmRows = androidRes.error ? [] : androidRes.data || [];

    if (webSubs.length === 0 && fcmRows.length === 0) {
      return jsonResponse({
        success: true,
        sent: 0,
        failed: 0,
        fcm_configured: hasFcmConfig,
        android_tokens: 0,
        web_subscriptions: 0,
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

    // 1. Dispatch Web Push subscriptions (only when VAPID keys are configured)
    if (hasWebPushVapid && webSubs.length > 0) {
      await Promise.all(
        webSubs.map(async (sub) => {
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
    }

    // 2. Dispatch Android FCM offline/lock-screen push tokens (when FCM_SERVICE_ACCOUNT_JSON is set)
    if (fcmRows.length > 0 && hasFcmConfig) {
      try {
        const fcmAuth = await getFcmAccessToken(fcmServiceAccountJson);
        if (fcmAuth) {
          const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${fcmAuth.projectId}/messages:send`;
          await Promise.all(
            fcmRows.map(async (row: { id: string; fcm_token: string }) => {
              try {
                const res = await fetch(fcmEndpoint, {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${fcmAuth.accessToken}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    message: {
                      token: row.fcm_token,
                      notification: { title, body },
                      android: {
                        priority: 'HIGH',
                        notification: {
                          channel_id: 'myyoupin_alerts',
                          color: '#EE4D2D',
                          default_sound: true,
                        },
                      },
                      data: {
                        notification_id: notificationId,
                        category,
                        link_url: linkUrl,
                      },
                    },
                  }),
                });
                if (res.ok) {
                  sent += 1;
                  await adminClient
                    .from('android_push_tokens')
                    .update({ last_success_at: new Date().toISOString(), last_error: '' })
                    .eq('id', row.id);
                } else {
                  failed += 1;
                  const errText = (await res.text().catch(() => '')).slice(0, 240);
                  if (res.status === 404 || errText.includes('UNREGISTERED')) {
                    deactivated += 1;
                    await adminClient
                      .from('android_push_tokens')
                      .update({ is_active: false, last_error: 'UNREGISTERED' })
                      .eq('id', row.id);
                  } else {
                    await adminClient
                      .from('android_push_tokens')
                      .update({ last_error: errText || `HTTP ${res.status}` })
                      .eq('id', row.id);
                  }
                }
              } catch (err) {
                failed += 1;
                await adminClient
                  .from('android_push_tokens')
                  .update({ last_error: String((err as Error)?.message || err).slice(0, 240) })
                  .eq('id', row.id);
              }
            })
          );
        }
      } catch {
        // Non-blocking if FCM service account secret is invalid or temporarily unreachable
      }
    }

    return jsonResponse({
      success: true,
      sent,
      failed,
      deactivated,
      total: webSubs.length + fcmRows.length,
      fcm_configured: hasFcmConfig,
      android_tokens: fcmRows.length,
      web_subscriptions: webSubs.length,
    });
  } catch (err) {
    return jsonResponse(
      { error: (err as Error)?.message || '发送 Web Push 通知失败' },
      500
    );
  }
});

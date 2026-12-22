import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: '服务端缺少 Supabase 配置' }, 500);
    }

    const body = await req.json().catch(() => ({}));
    const token = String(body?.token ?? '').trim();
    if (!token || token.length < 16) {
      return jsonResponse({ error: '无效的专属登录链接' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: row, error: lookupErr } = await adminClient
      .from('quick_login_tokens')
      .select('id, user_id, email, redirect_to, is_active, expires_at, use_count')
      .eq('token', token)
      .maybeSingle();

    if (lookupErr || !row || !row.is_active) {
      return jsonResponse({ error: '该专属登录链接无效或已停用' }, 401);
    }

    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      return jsonResponse({ error: '该专属登录链接已过期' }, 401);
    }

    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, email, account_status, role')
      .eq('id', row.user_id)
      .maybeSingle();

    if (!profile || profile.account_status !== 'active') {
      return jsonResponse({ error: '该账号已被停用，无法登录' }, 403);
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: profile.email || row.email,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkErr || !tokenHash) {
      return jsonResponse(
        { error: linkErr?.message || '生成一键登录凭证失败' },
        500
      );
    }

    await adminClient
      .from('quick_login_tokens')
      .update({
        last_used_at: new Date().toISOString(),
        use_count: (row.use_count || 0) + 1,
      })
      .eq('id', row.id);

    return jsonResponse({
      success: true,
      token_hash: tokenHash,
      email: profile.email || row.email,
      redirect_to: row.redirect_to || '/merchant',
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : '服务器内部错误' },
      500
    );
  }
});

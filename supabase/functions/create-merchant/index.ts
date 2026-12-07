import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireCaller } from '../_shared/supabaseAdmin.ts';

function slugifyStore(name: string) {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = crypto.randomUUID().slice(0, 6);
  return `${base || 'store'}-${suffix}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const ctx = await requireCaller(req);
    if ('error' in ctx) {
      return jsonResponse({ error: ctx.error }, ctx.status);
    }

    const { adminClient, caller } = ctx;
    if (caller.role !== 'super_admin' && caller.role !== 'agent_admin') {
      return jsonResponse(
        { error: '权限不足：仅超级管理员或代理管理员可创建商家账号' },
        403
      );
    }

    const body = await req.json();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const fullName = String(body.full_name ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const storeName = String(body.store_name ?? '').trim();
    const description = String(body.description ?? '').trim();
    const ssmNo = String(body.ssm_registration_no ?? '').trim();
    const state = String(body.state ?? 'W.P. Kuala Lumpur').trim();
    const city = String(body.city ?? 'Kuala Lumpur').trim();

    if (!email || password.length < 8 || !fullName || !storeName) {
      return jsonResponse(
        { error: '请填写完整的商家邮箱、至少8位密码、负责人姓名及店铺名称' },
        400
      );
    }

    // 关键安全规则：代理管理员创建的商家必须强制绑定到其自身团队，绝不采信前端传入的 agent_team_id
    let resolvedTeamId: string | null = null;
    if (caller.role === 'agent_admin') {
      const { data: callerTeam, error: teamLookupErr } = await adminClient
        .from('agent_teams')
        .select('id, status')
        .eq('agent_admin_id', caller.id)
        .single();

      if (teamLookupErr || !callerTeam) {
        return jsonResponse({ error: '未找到您的代理团队，无法开通商家' }, 400);
      }
      if (callerTeam.status !== 'active') {
        return jsonResponse({ error: '您的代理团队已被停用，无法开通新商家' }, 403);
      }
      resolvedTeamId = callerTeam.id;
    } else if (body.agent_team_id) {
      resolvedTeamId = String(body.agent_team_id);
    }

    const { data: createdAuth, error: createAuthErr } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, phone },
      });

    if (createAuthErr || !createdAuth.user) {
      return jsonResponse(
        { error: createAuthErr?.message || '创建商家认证账号失败' },
        400
      );
    }

    const newUserId = createdAuth.user.id;

    try {
      const { error: profileErr } = await adminClient
        .from('profiles')
        .update({
          full_name: fullName,
          phone,
          role: 'merchant',
          account_status: 'active',
        })
        .eq('id', newUserId);

      if (profileErr) throw profileErr;

      const { data: merchantData, error: merchantErr } = await adminClient
        .from('merchants')
        .insert({
          owner_id: newUserId,
          agent_team_id: resolvedTeamId,
          store_name: storeName,
          slug: slugifyStore(storeName),
          description,
          ssm_registration_no: ssmNo || null,
          state,
          city,
          status: 'active',
          created_by: caller.id,
        })
        .select()
        .single();

      if (merchantErr) throw merchantErr;

      return jsonResponse({
        success: true,
        merchant: merchantData,
      });
    } catch (dbErr) {
      await adminClient.auth.admin.deleteUser(newUserId);
      return jsonResponse(
        { error: dbErr instanceof Error ? dbErr.message : '保存店铺档案失败' },
        400
      );
    }
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : '服务器内部错误' },
      500
    );
  }
});

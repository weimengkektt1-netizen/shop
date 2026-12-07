import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireCaller } from '../_shared/supabaseAdmin.ts';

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
    if (caller.role !== 'super_admin') {
      return jsonResponse(
        { error: '权限不足：仅超级管理员（Super Admin）可创建代理管理员账号' },
        403
      );
    }

    const body = await req.json();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const fullName = String(body.full_name ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const teamName = String(body.team_name ?? '').trim();
    const teamCode = String(body.team_code ?? '')
      .trim()
      .toUpperCase();
    const region = String(body.region ?? 'Klang Valley').trim();

    if (!email || password.length < 8 || !fullName || !teamName || !teamCode) {
      return jsonResponse(
        { error: '请填写完整的邮箱、至少8位密码、姓名、团队名称及团队编号' },
        400
      );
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
        { error: createAuthErr?.message || '创建代理管理员认证账号失败' },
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
          role: 'agent_admin',
          account_status: 'active',
        })
        .eq('id', newUserId);

      if (profileErr) throw profileErr;

      const { data: teamData, error: teamErr } = await adminClient
        .from('agent_teams')
        .insert({
          name: teamName,
          code: teamCode,
          agent_admin_id: newUserId,
          region,
          status: 'active',
        })
        .select()
        .single();

      if (teamErr) throw teamErr;

      return jsonResponse({
        success: true,
        agent_admin_id: newUserId,
        team: teamData,
      });
    } catch (dbErr) {
      // 回滚 Auth 用户，避免脏数据
      await adminClient.auth.admin.deleteUser(newUserId);
      return jsonResponse(
        { error: dbErr instanceof Error ? dbErr.message : '保存代理团队信息失败' },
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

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
    if (caller.role !== 'super_admin' && caller.role !== 'agent_admin') {
      return jsonResponse({ error: '权限不足' }, 403);
    }

    const body = await req.json();
    const targetUserId = String(body.target_user_id ?? '');
    const nextStatus = String(body.next_status ?? '');

    if (!targetUserId || !['active', 'suspended'].includes(nextStatus)) {
      return jsonResponse({ error: '参数无效：需提供目标用户与合法状态' }, 400);
    }

    if (targetUserId === caller.id) {
      return jsonResponse({ error: '不可停用当前正在使用的自身账号' }, 400);
    }

    const { data: targetProfile, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role')
      .eq('id', targetUserId)
      .single();

    if (targetErr || !targetProfile) {
      return jsonResponse({ error: '目标账号不存在' }, 404);
    }

    if (caller.role === 'agent_admin') {
      if (targetProfile.role !== 'merchant') {
        return jsonResponse(
          { error: '权限不足：代理管理员仅可管理本团队名下商家账号状态' },
          403
        );
      }

      const { data: callerTeam } = await adminClient
        .from('agent_teams')
        .select('id')
        .eq('agent_admin_id', caller.id)
        .single();

      const { data: targetMerchant } = await adminClient
        .from('merchants')
        .select('id, agent_team_id')
        .eq('owner_id', targetUserId)
        .single();

      if (!callerTeam || !targetMerchant || targetMerchant.agent_team_id !== callerTeam.id) {
        return jsonResponse(
          { error: '越权拦截：该商家不属于您的代理团队' },
          403
        );
      }
    }

    const { error: updProfileErr } = await adminClient
      .from('profiles')
      .update({ account_status: nextStatus })
      .eq('id', targetUserId);

    if (updProfileErr) throw updProfileErr;

    if (targetProfile.role === 'merchant') {
      await adminClient
        .from('merchants')
        .update({ status: nextStatus })
        .eq('owner_id', targetUserId);
    } else if (targetProfile.role === 'agent_admin') {
      await adminClient
        .from('agent_teams')
        .update({ status: nextStatus })
        .eq('agent_admin_id', targetUserId);
    }

    return jsonResponse({
      success: true,
      target_user_id: targetUserId,
      account_status: nextStatus,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : '更新账号状态失败' },
      500
    );
  }
});

import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireCaller } from '../_shared/supabaseAdmin.ts';

interface BuyerInput {
  email?: string;
  password?: string;
  full_name?: string;
  phone?: string;
}

const DEFAULT_BUYER_PASSWORD = 'Aa112233';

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
        { error: '权限不足：仅网站超级管理员（Super Admin）可创建或批量生成买家账号' },
        403
      );
    }

    const body = await req.json();
    const rawList: BuyerInput[] = Array.isArray(body?.buyers)
      ? body.buyers
      : body?.email
        ? [body]
        : [];

    if (rawList.length === 0) {
      return jsonResponse({ error: '请提供至少 1 个买家账号信息' }, 400);
    }
    if (rawList.length > 50) {
      return jsonResponse({ error: '单次最多批量创建 50 个买家账号' }, 400);
    }

    const created: Array<{
      id: string;
      email: string;
      full_name: string;
      phone: string;
      password: string;
    }> = [];
    const failed: Array<{ email: string; full_name: string; error: string }> = [];

    for (const item of rawList) {
      const email = String(item.email ?? '').trim().toLowerCase();
      const password = String(item.password ?? DEFAULT_BUYER_PASSWORD) || DEFAULT_BUYER_PASSWORD;
      const fullName = String(item.full_name ?? '').trim();
      const phone = String(item.phone ?? '').trim();

      if (!email || !fullName || password.length < 8) {
        failed.push({
          email: email || '(空邮箱)',
          full_name: fullName || '(空姓名)',
          error: '邮箱、华人姓名不能为空，且密码至少8位',
        });
        continue;
      }

      const { data: createdAuth, error: createAuthErr } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName, phone },
        });

      if (createAuthErr || !createdAuth.user) {
        failed.push({
          email,
          full_name: fullName,
          error: createAuthErr?.message || '创建买家认证账号失败',
        });
        continue;
      }

      const newUserId = createdAuth.user.id;
      const { error: profileErr } = await adminClient
        .from('profiles')
        .update({
          full_name: fullName,
          phone,
          role: 'buyer',
          account_status: 'active',
        })
        .eq('id', newUserId);

      if (profileErr) {
        await adminClient.auth.admin.deleteUser(newUserId);
        failed.push({
          email,
          full_name: fullName,
          error: profileErr.message || '保存买家资料失败',
        });
        continue;
      }

      created.push({
        id: newUserId,
        email,
        full_name: fullName,
        phone,
        password,
      });
    }

    if (created.length === 0 && failed.length > 0) {
      return jsonResponse(
        {
          error: failed[0].error,
          created,
          failed,
        },
        400
      );
    }

    return jsonResponse({
      success: true,
      created,
      failed,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : '服务器内部错误' },
      500
    );
  }
});

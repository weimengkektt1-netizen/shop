import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export async function requireCaller(req: Request) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    throw new Error('Edge Function 缺少 Supabase 服务端环境变量');
  }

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
    return { error: '您的账号已被停用，无权执行该操作', status: 403 as const };
  }

  return { adminClient, caller: profile, status: 200 as const };
}

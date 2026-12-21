import { assertSupabaseConfigured } from '../lib/supabase.js';

/**
 * 公开注册入口：仅用于注册买家（Buyer）账号。
 * 绝不向前端暴露或传递任何角色参数；数据库触发器会强制写入 role = 'buyer'。
 */
export async function registerBuyer({ fullName, email, password, phone }) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: fullName.trim(),
        phone: phone?.trim() || '',
      },
      emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}login`,
    },
  });
  if (error) throw error;
  return data;
}

export async function loginWithEmail({ email, password }) {
  const client = assertSupabaseConfigured();
  const identifier = String(email || '').trim();
  let resolvedEmail = identifier;

  if (identifier && !identifier.includes('@')) {
    const { data: foundEmail, error: resolveErr } = await client.rpc('resolve_login_email', {
      p_identifier: identifier,
    });
    if (resolveErr) {
      throw new Error('手机号码登录服务暂不可用，请改用电子邮箱登录');
    }
    if (!foundEmail) {
      throw new Error('未找到该手机号码对应的账号，请检查号码或改用电子邮箱登录');
    }
    resolvedEmail = String(foundEmail).trim();
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: resolvedEmail,
    password,
  });
  if (error) throw error;
  return data;
}

export async function sendPasswordReset(email) {
  const client = assertSupabaseConfigured();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}reset-password`,
  });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  const client = assertSupabaseConfigured();
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

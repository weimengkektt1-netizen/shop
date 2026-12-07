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
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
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

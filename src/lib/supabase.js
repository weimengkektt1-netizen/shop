import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseAnonKey.includes('your-public-anon-key');

/**
 * Public Supabase client initialized strictly with the public anon key.
 * Service role keys must NEVER exist in frontend code.
 */
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function assertSupabaseConfigured() {
  if (!supabase) {
    throw new Error(
      'Supabase 后端尚未配置。请在项目根目录创建 .env 并填入 VITE_SUPABASE_URL 与 VITE_SUPABASE_ANON_KEY，同时执行 supabase/migrations 建表脚本。'
    );
  }
  return supabase;
}

export function createEphemeralAuthClient() {
  assertSupabaseConfigured();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'myyoupin-ephemeral-signup',
    },
  });
}

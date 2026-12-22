-- ============================================================================
-- 大马优品 MYYouPin · 039:
--   专属一键登录令牌表 (quick_login_tokens)
--   - 仅限 super_admin / service_role 读写，匿名与普通用户无权查询
--   - 由 magic-login Edge Function 在服务端校验令牌并换取一次性 Supabase OTP
-- ============================================================================

create table if not exists public.quick_login_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  redirect_to text not null default '/merchant',
  label text not null default '',
  is_active boolean not null default true,
  expires_at timestamptz null,
  last_used_at timestamptz null,
  use_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.quick_login_tokens enable row level security;

drop policy if exists "quick_login_tokens_super_admin_all" on public.quick_login_tokens;
create policy "quick_login_tokens_super_admin_all"
on public.quick_login_tokens
for all
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

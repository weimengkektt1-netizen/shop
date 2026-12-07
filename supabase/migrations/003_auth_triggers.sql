-- ============================================================================
-- 大马优品 MYYouPin · Phase 2/3: 严格注册与防提权触发器
-- ============================================================================

-- 1. 公开注册触发器：无论客户端传递什么 metadata，一律强制设为 buyer。
--    Super Admin / Agent Admin / Merchant 账号只能通过受保护的 Edge Function 创建并提权。
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    full_name,
    phone,
    role,
    account_status
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    'buyer',
    'active'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. 防止任何非 Super Admin 或非 service_role 通过 API 修改 role / account_status
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role public.user_role;
  v_jwt_role text;
begin
  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );

  if v_jwt_role = 'service_role' then
    return new;
  end if;

  if auth.uid() is null and v_jwt_role is null then
    return new;
  end if;

  if auth.uid() is null then
    raise exception '未经授权的账号修改请求';
  end if;

  select role into v_caller_role from public.profiles where id = auth.uid();

  if v_caller_role = 'super_admin' then
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception '安全限制：禁止自行或越权修改账号角色';
  end if;

  -- 仅允许超级管理员修改任意用户状态；代理管理员可通过 Edge Function 管理其名下商家状态
  if new.account_status is distinct from old.account_status then
    raise exception '安全限制：禁止自行修改账号启用状态';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_columns on public.profiles;
create trigger trg_protect_profile_privileged_columns
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_columns();

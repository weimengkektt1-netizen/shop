-- ============================================================
-- Migration 053: Android FCM Offline Push Tokens
-- Stores Firebase Cloud Messaging device tokens for background
-- & lock-screen push notifications in the MYYouPin Android App.
-- ============================================================

create table if not exists public.android_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  fcm_token text not null unique,
  device_label text not null default 'Android App',
  app_version text not null default '1.2.0',
  is_active boolean not null default true,
  last_success_at timestamptz,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_android_push_tokens_user_active
  on public.android_push_tokens (user_id, is_active);

alter table public.android_push_tokens enable row level security;

drop policy if exists "android_push_tokens_select_own" on public.android_push_tokens;
create policy "android_push_tokens_select_own"
  on public.android_push_tokens
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "android_push_tokens_delete_own" on public.android_push_tokens;
create policy "android_push_tokens_delete_own"
  on public.android_push_tokens
  for delete
  to authenticated
  using (user_id = auth.uid());

create or replace function public.upsert_android_push_token(
  p_token text,
  p_device_label text default 'Android App',
  p_app_version text default '1.2.0'
)
returns public.android_push_tokens
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_token text := trim(coalesce(p_token, ''));
  v_row public.android_push_tokens;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if length(v_token) < 20 then
    raise exception 'Invalid FCM token';
  end if;

  insert into public.android_push_tokens (
    user_id,
    fcm_token,
    device_label,
    app_version,
    is_active,
    last_error,
    updated_at
  )
  values (
    v_uid,
    v_token,
    left(coalesce(nullif(trim(p_device_label), ''), 'Android App'), 120),
    left(coalesce(nullif(trim(p_app_version), ''), '1.2.0'), 40),
    true,
    '',
    now()
  )
  on conflict (fcm_token) do update
    set user_id = excluded.user_id,
        device_label = excluded.device_label,
        app_version = excluded.app_version,
        is_active = true,
        last_error = '',
        updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.upsert_android_push_token(text, text, text) to authenticated;

create or replace function public.remove_android_push_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;
  delete from public.android_push_tokens
   where fcm_token = trim(coalesce(p_token, ''))
     and user_id = v_uid;
  return true;
end;
$$;

grant execute on function public.remove_android_push_token(text) to authenticated;

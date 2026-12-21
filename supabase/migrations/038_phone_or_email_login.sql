-- ============================================================================
-- 大马优品 MYYouPin · 038:
--   支持使用「电子邮箱」或「马来西亚手机号码」登录：
--   - 新增 normalize_my_phone(text) 统一清洗空格、横杠及 +60 / 60 前缀
--   - 新增 SECURITY DEFINER RPC resolve_login_email(text)，仅返回匹配邮箱，
--     不向匿名用户暴露 profiles 表的其他字段
-- ============================================================================

create or replace function public.normalize_my_phone(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');
  if v_digits = '' then
    return '';
  end if;
  if left(v_digits, 2) = '60' and length(v_digits) >= 10 then
    v_digits := '0' || substr(v_digits, 3);
  end if;
  return v_digits;
end;
$$;

create or replace function public.resolve_login_email(p_identifier text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_input text := trim(coalesce(p_identifier, ''));
  v_norm text;
  v_email text;
begin
  if v_input = '' then
    return null;
  end if;

  if position('@' in v_input) > 0 then
    return lower(v_input);
  end if;

  v_norm := public.normalize_my_phone(v_input);
  if length(v_norm) < 8 then
    return null;
  end if;

  select p.email
    into v_email
  from public.profiles p
  where public.normalize_my_phone(p.phone) = v_norm
    and p.email is not null
    and trim(p.email) <> ''
  order by (p.account_status = 'active') desc, p.created_at asc
  limit 1;

  return nullif(lower(trim(coalesce(v_email, ''))), '');
end;
$$;

revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

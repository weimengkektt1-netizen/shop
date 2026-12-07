-- ============================================================================
-- 大马优品 MYYouPin · Security Fix 008:
-- 修复 SECURITY DEFINER 触发器中 current_user 恒为 postgres 导致 API 提权拦截失效的问题
-- ============================================================================

-- 1. 修复 profiles 防提权触发器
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

  if new.account_status is distinct from old.account_status then
    raise exception '安全限制：禁止自行修改账号启用状态';
  end if;

  return new;
end;
$$;

-- 2. 修复 merchants 防篡改团队归属与状态触发器
create or replace function public.protect_merchant_privileged_columns()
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

  v_caller_role := public.get_my_role();
  if v_caller_role = 'super_admin' then
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id or new.agent_team_id is distinct from old.agent_team_id then
    raise exception '安全限制：禁止自行修改店铺归属人或所属代理团队';
  end if;

  if v_caller_role = 'merchant' and new.status is distinct from old.status then
    raise exception '安全限制：商家不可自行修改店铺审核/停用状态';
  end if;

  return new;
end;
$$;

-- 3. 修复 product_reviews 防刷单与防互改字段触发器
create or replace function public.protect_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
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

  v_role := public.get_my_role();
  if v_role = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not exists (
      select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.id = new.order_id
        and o.buyer_id = auth.uid()
        and o.order_status <> 'cancelled'
        and oi.product_id = new.product_id
    ) then
      raise exception '仅已购买该商品的买家可发表评价';
    end if;

    new.buyer_id := auth.uid();
    new.merchant_id := (select merchant_id from public.products where id = new.product_id);
    new.merchant_reply := '';
    new.merchant_replied_at := null;
    new.is_visible := true;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if auth.uid() = old.buyer_id then
      new.merchant_reply := old.merchant_reply;
      new.merchant_replied_at := old.merchant_replied_at;
      new.is_visible := old.is_visible;
      return new;
    end if;

    if old.merchant_id = public.get_my_merchant_id() then
      new.rating := old.rating;
      new.comment := old.comment;
      new.is_visible := old.is_visible;
      if new.merchant_reply is distinct from old.merchant_reply then
        new.merchant_replied_at := now();
      end if;
      return new;
    end if;
  end if;

  return new;
end;
$$;

-- 恢复测试买家角色为 buyer（此前测试中验证到的提权漏洞导致其被误改）
update public.profiles
set role = 'buyer', account_status = 'active'
where lower(email) = 'qa.buyer.test@gmail.com';

-- ============================================================================
-- 大马优品 MYYouPin · 016: 安全删除代理管理员 / 商家（卖家）功能与权限校验
-- ============================================================================
-- 说明：
-- 1. 仅 Super Admin 可删除代理管理员/代理团队（原旗下商家自动解绑转为平台直营）。
-- 2. Super Admin 可删除任意商家；若商家存在历史订单/财务记录，需显式传入 p_force_delete_orders := true。
-- 3. Agent Admin 仅可对自己团队名下的商家执行「移出本团队 (unlink_team)」或「删除未产生订单的新商家 (delete)」，
--    严格禁止越权删除其他团队商家、禁止强制清理历史订单、禁止删除代理或超级管理员。
-- 4. 所有删除操作均记录至 admin_audit_logs。

-- 补齐 after_sales_requests.reviewed_by 的 ON DELETE SET NULL（避免外键阻塞人员删除）
do $$
begin
  if exists (
    select 1
    from information_schema.table_constraints
    where table_schema = 'public'
      and table_name = 'after_sales_requests'
      and constraint_name = 'after_sales_requests_reviewed_by_fkey'
  ) then
    alter table public.after_sales_requests
      drop constraint after_sales_requests_reviewed_by_fkey;
    alter table public.after_sales_requests
      add constraint after_sales_requests_reviewed_by_fkey
      foreign key (reviewed_by) references public.profiles(id) on delete set null;
  end if;
end $$;

-- 1. 超级管理员删除代理管理员与代理团队
create or replace function public.admin_delete_agent_team(
  p_team_id uuid,
  p_force_delete_orders boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_team record;
  v_agent_email text := '';
  v_agent_name text := '';
  v_merchant_count integer := 0;
  v_buyer_order_count integer := 0;
  v_deleted_order_ids uuid[];
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  v_role := public.get_my_role();
  if v_role <> 'super_admin' then
    raise exception '权限不足：仅超级管理员（Super Admin）可删除代理团队与代理账号';
  end if;

  select id, name, code, agent_admin_id
  into v_team
  from public.agent_teams
  where id = p_team_id;

  if not found then
    raise exception '代理团队不存在或已被删除';
  end if;

  if v_team.agent_admin_id = v_uid then
    raise exception '不可删除当前正在使用的超级管理员自身账号';
  end if;

  select coalesce(email, ''), coalesce(full_name, '')
  into v_agent_email, v_agent_name
  from public.profiles
  where id = v_team.agent_admin_id;

  select count(*) into v_merchant_count
  from public.merchants
  where agent_team_id = p_team_id;

  select count(*) into v_buyer_order_count
  from public.orders
  where buyer_id = v_team.agent_admin_id;

  if v_buyer_order_count > 0 and not coalesce(p_force_delete_orders, false) then
    raise exception '该代理负责人账号下关联了 % 笔买家消费订单，请勾选强制清理关联订单后再删除', v_buyer_order_count;
  end if;

  -- 先将旗下商家转为平台直营，不误删正常经营中的商家
  update public.merchants
  set agent_team_id = null
  where agent_team_id = p_team_id;

  -- 若确认强制清理该账号作为买家下单的记录
  if coalesce(p_force_delete_orders, false) and v_buyer_order_count > 0 then
    select coalesce(array_agg(id), '{}') into v_deleted_order_ids
    from public.orders
    where buyer_id = v_team.agent_admin_id;

    delete from public.after_sales_requests
    where buyer_id = v_team.agent_admin_id or order_id = any(v_deleted_order_ids);

    delete from public.order_financials
    where order_id = any(v_deleted_order_ids);

    delete from public.payment_transactions
    where buyer_id = v_team.agent_admin_id;

    delete from public.orders
    where id = any(v_deleted_order_ids);
  end if;

  -- 清理其余引用该用户 profile 的可空外键
  update public.after_sales_requests set reviewed_by = null where reviewed_by = v_team.agent_admin_id;
  update public.merchants set created_by = null where created_by = v_team.agent_admin_id;
  update public.platform_settings set updated_by = null where updated_by = v_team.agent_admin_id;
  update public.payment_gateway_configs set updated_by = null where updated_by = v_team.agent_admin_id;
  update public.commission_rules set updated_by = null where updated_by = v_team.agent_admin_id;
  update public.order_financials set settled_by = null where settled_by = v_team.agent_admin_id;
  update public.payment_transactions set verified_by = null where verified_by = v_team.agent_admin_id;
  update public.vouchers set created_by = null where created_by = v_team.agent_admin_id;
  update public.promotions set created_by = null where created_by = v_team.agent_admin_id;
  update public.wallet_topups set reviewed_by = null where reviewed_by = v_team.agent_admin_id;
  update public.wallet_withdrawals set reviewed_by = null where reviewed_by = v_team.agent_admin_id;
  update public.wallet_transactions set created_by = null where created_by = v_team.agent_admin_id;
  update public.product_questions set answered_by = null where answered_by = v_team.agent_admin_id;
  update public.admin_audit_logs set admin_id = null where admin_id = v_team.agent_admin_id;

  -- 删除代理团队记录
  delete from public.agent_teams where id = p_team_id;

  -- 删除认证用户（级联删除 profiles、wallets、notifications 等）
  begin
    delete from auth.users where id = v_team.agent_admin_id;
  exception when insufficient_privilege then
    delete from public.profiles where id = v_team.agent_admin_id;
  end;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_uid,
    'delete_agent_team',
    'agent_team',
    p_team_id::text,
    '删除代理团队「' || v_team.name || ' (' || v_team.code || ')」，原旗下 ' || v_merchant_count || ' 家商家已转为平台直营',
    jsonb_build_object(
      'team_name', v_team.name,
      'team_code', v_team.code,
      'agent_admin_id', v_team.agent_admin_id,
      'agent_email', v_agent_email,
      'agent_name', v_agent_name,
      'unlinked_merchants', v_merchant_count,
      'force_delete_orders', coalesce(p_force_delete_orders, false)
    )
  );

  return jsonb_build_object(
    'success', true,
    'deleted_team_id', p_team_id,
    'unlinked_merchants', v_merchant_count
  );
end;
$$;

revoke all on function public.admin_delete_agent_team(uuid, boolean) from public;
grant execute on function public.admin_delete_agent_team(uuid, boolean) to authenticated;

-- 2. 分级权限删除商家（卖家）或将商家移出团队
create or replace function public.scoped_delete_merchant(
  p_merchant_id uuid,
  p_force_delete_orders boolean default false,
  p_mode text default 'delete'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_my_team_id uuid;
  v_merchant record;
  v_owner_email text := '';
  v_owner_name text := '';
  v_order_count integer := 0;
  v_buyer_order_count integer := 0;
  v_deleted_order_ids uuid[];
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  v_role := public.get_my_role();
  if v_role not in ('super_admin', 'agent_admin') then
    raise exception '权限不足：仅超级管理员或所属代理管理员可执行该操作';
  end if;

  if p_mode not in ('delete', 'unlink_team') then
    raise exception '无效的操作模式';
  end if;

  select id, owner_id, agent_team_id, store_name, slug
  into v_merchant
  from public.merchants
  where id = p_merchant_id;

  if not found then
    raise exception '商家店铺不存在或已被删除';
  end if;

  if v_merchant.owner_id = v_uid then
    raise exception '不可删除当前正在使用的自身账号';
  end if;

  if v_role = 'agent_admin' then
    v_my_team_id := public.get_my_agent_team_id();
    if v_my_team_id is null or v_merchant.agent_team_id is distinct from v_my_team_id then
      raise exception '越权拦截：该商家不属于您的代理团队';
    end if;
    if coalesce(p_force_delete_orders, false) then
      raise exception '权限不足：代理管理员不可强制清理历史订单与财务记录';
    end if;
  end if;

  -- 模式 A：仅移出本团队（转为平台直营）
  if p_mode = 'unlink_team' then
    update public.merchants
    set agent_team_id = null
    where id = p_merchant_id;

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
    values (
      v_uid,
      'unlink_merchant_team',
      'merchant',
      p_merchant_id::text,
      '将商家「' || v_merchant.store_name || '」移出代理团队，转为平台直营',
      jsonb_build_object(
        'actor_role', v_role,
        'merchant_id', p_merchant_id,
        'previous_team_id', v_merchant.agent_team_id
      )
    );

    return jsonb_build_object(
      'success', true,
      'mode', 'unlink_team',
      'merchant_id', p_merchant_id
    );
  end if;

  -- 模式 B：彻底删除商家、商品与商家账号
  select coalesce(email, ''), coalesce(full_name, '')
  into v_owner_email, v_owner_name
  from public.profiles
  where id = v_merchant.owner_id;

  select count(distinct oid) into v_order_count
  from (
    select id as oid from public.orders where merchant_id = p_merchant_id
    union
    select order_id as oid from public.order_items where merchant_id = p_merchant_id
    union
    select order_id as oid from public.order_financials where merchant_id = p_merchant_id
  ) q;

  select count(*) into v_buyer_order_count
  from public.orders
  where buyer_id = v_merchant.owner_id;

  if (v_order_count > 0 or v_buyer_order_count > 0) and not coalesce(p_force_delete_orders, false) then
    if v_role = 'agent_admin' then
      raise exception '该商家名下已产生 % 笔订单或财务记录，代理不可直接删除；请改为“移出团队”或联系超级管理员处理', (v_order_count + v_buyer_order_count);
    else
      raise exception '该商家关联了 % 笔订单或财务流水，请在删除弹窗中勾选“同时清理历史订单与财务流水”后再确认', (v_order_count + v_buyer_order_count);
    end if;
  end if;

  if (v_order_count > 0 or v_buyer_order_count > 0) and v_role = 'super_admin' and coalesce(p_force_delete_orders, false) then
    select coalesce(array_agg(distinct id), '{}') into v_deleted_order_ids
    from public.orders
    where merchant_id = p_merchant_id or buyer_id = v_merchant.owner_id;

    delete from public.after_sales_requests
    where merchant_id = p_merchant_id
       or buyer_id = v_merchant.owner_id
       or order_id = any(v_deleted_order_ids);

    delete from public.order_financials
    where merchant_id = p_merchant_id
       or order_id = any(v_deleted_order_ids);

    -- 从合并结账的 payment_transactions 中剥离被删订单 ID，并删除该店主自己作为买家的支付记录
    if cardinality(v_deleted_order_ids) > 0 then
      update public.payment_transactions
      set order_ids = array(
        select oid from unnest(order_ids) as oid
        where oid <> all(v_deleted_order_ids)
      )
      where order_ids && v_deleted_order_ids;

      delete from public.payment_transactions
      where cardinality(order_ids) = 0
        and buyer_id = v_merchant.owner_id;
    end if;

    delete from public.payment_transactions where buyer_id = v_merchant.owner_id;

    delete from public.order_items
    where merchant_id = p_merchant_id
       or order_id = any(v_deleted_order_ids);

    delete from public.orders
    where id = any(v_deleted_order_ids);
  end if;

  -- 清理引用店主 profile 的可空外键
  update public.after_sales_requests set reviewed_by = null where reviewed_by = v_merchant.owner_id;
  update public.merchants set created_by = null where created_by = v_merchant.owner_id;
  update public.platform_settings set updated_by = null where updated_by = v_merchant.owner_id;
  update public.payment_gateway_configs set updated_by = null where updated_by = v_merchant.owner_id;
  update public.commission_rules set updated_by = null where updated_by = v_merchant.owner_id;
  update public.order_financials set settled_by = null where settled_by = v_merchant.owner_id;
  update public.payment_transactions set verified_by = null where verified_by = v_merchant.owner_id;
  update public.vouchers set created_by = null where created_by = v_merchant.owner_id;
  update public.promotions set created_by = null where created_by = v_merchant.owner_id;
  update public.wallet_topups set reviewed_by = null where reviewed_by = v_merchant.owner_id;
  update public.wallet_withdrawals set reviewed_by = null where reviewed_by = v_merchant.owner_id;
  update public.wallet_transactions set created_by = null where created_by = v_merchant.owner_id;
  update public.product_questions set answered_by = null where answered_by = v_merchant.owner_id;
  update public.admin_audit_logs set admin_id = null where admin_id = v_merchant.owner_id;

  -- 删除商家全部商品与店铺记录（级联清理图片、规格、销量计数器、评价、关注、客服对话等）
  delete from public.products where merchant_id = p_merchant_id;
  delete from public.merchants where id = p_merchant_id;

  -- 删除认证用户（级联删除 profiles、wallets 等）
  begin
    delete from auth.users where id = v_merchant.owner_id;
  exception when insufficient_privilege then
    delete from public.profiles where id = v_merchant.owner_id;
  end;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_uid,
    'delete_merchant',
    'merchant',
    p_merchant_id::text,
    '彻底删除商家「' || v_merchant.store_name || '」及其商品与登录账号',
    jsonb_build_object(
      'actor_role', v_role,
      'merchant_id', p_merchant_id,
      'store_name', v_merchant.store_name,
      'owner_id', v_merchant.owner_id,
      'owner_email', v_owner_email,
      'owner_name', v_owner_name,
      'deleted_orders', v_order_count + v_buyer_order_count,
      'force_delete_orders', coalesce(p_force_delete_orders, false)
    )
  );

  return jsonb_build_object(
    'success', true,
    'mode', 'delete',
    'deleted_merchant_id', p_merchant_id,
    'deleted_orders', v_order_count + v_buyer_order_count
  );
end;
$$;

revoke all on function public.scoped_delete_merchant(uuid, boolean, text) from public;
grant execute on function public.scoped_delete_merchant(uuid, boolean, text) to authenticated;

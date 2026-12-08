-- ============================================================================
-- 大马优品 MYYouPin · 017: 开发/QA 测试评价生成与清理工具（与真实订单评价严格隔离）
-- ============================================================================
-- 说明：
-- 1. is_test_data = true 的测试评价严格不关联真实 order_id / buyer_id（均强制为 NULL），
--    不伪造真实买家账号或“已验证购买”标识，前台明确标注「测试评价」。
-- 2. 仅限 Super Admin、所属 Agent Admin 或所属 Merchant 为对应权限范围内的商品生成与一键清理测试评价。

alter table public.product_reviews
  add column if not exists is_test_data boolean not null default false,
  add column if not exists test_reviewer_label text not null default '';

alter table public.product_reviews
  alter column order_id drop not null,
  alter column buyer_id drop not null;

alter table public.product_reviews
  drop constraint if exists chk_product_reviews_real_or_test;

alter table public.product_reviews
  add constraint chk_product_reviews_real_or_test
  check (
    (is_test_data = false and order_id is not null and buyer_id is not null)
    or (is_test_data = true and order_id is null and buyer_id is null)
  );

create index if not exists idx_product_reviews_test_flag
  on public.product_reviews(product_id, is_test_data);

-- 更新 protect_review_fields：仅允许受控 RPC 通过 app.allow_test_review_seed 写入测试评价，防止前端直插伪造评价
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

  if current_setting('app.allow_test_review_seed', true) = 'true' then
    return new;
  end if;

  v_role := public.get_my_role();
  if v_role = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_test_data := false;
    new.test_reviewer_label := '';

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
    new.is_test_data := old.is_test_data;
    new.test_reviewer_label := old.test_reviewer_label;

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

-- 生成单条开发测试用随机好评（不伪造 auth.users 或真实订单）
create or replace function public.generate_test_product_review(
  p_product_id uuid,
  p_rating integer default null,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_prod record;
  v_rating integer;
  v_comment text;
  v_reviewer_label text;
  v_prefixes text[] := array[
    'QA测试用户·KL',
    '测试评价员·Selangor',
    '开发测试账号·Penang',
    '测试体验官·Johor',
    'QA样本用户·Ipoh',
    '模拟访客·Melaka',
    '测试用户·Sarawak',
    '内测评价·Sabah'
  ];
  v_comments text[] := array[
    '【测试评价】商品包装完整严实，西马快递隔天就送达，实物与图片完全一致，性价比很高。',
    '【测试评价】品质超出预期，做工细腻，客服回复速度也很快，推荐大家下单！',
    '【测试评价】已经回购第二次了，马来西亚本地直发真的很快，日期新鲜，五星好评！',
    '【测试评价】趁免邮活动入手的，收到检查完好无损，实用又耐用，满分好评！',
    '【测试评价】外观质感很好，送礼自用都合适，商家打包很用心，物流跟踪很及时。',
    '【测试评价】发货超快，当天下午下单第二天上午就到了，整体体验非常满意！'
  ];
  v_review public.product_reviews%rowtype;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  v_role := public.get_my_role();
  if v_role not in ('super_admin', 'agent_admin', 'merchant') then
    raise exception '权限不足：买家不可生成测试评价数据';
  end if;

  select p.id, p.merchant_id, m.agent_team_id
  into v_prod
  from public.products p
  join public.merchants m on m.id = p.merchant_id
  where p.id = p_product_id;

  if not found then
    raise exception '商品不存在';
  end if;

  if v_role = 'merchant' and v_prod.merchant_id <> public.get_my_merchant_id() then
    raise exception '越权拦截：商家仅可为自己店铺的商品生成测试评价';
  end if;

  if v_role = 'agent_admin' and v_prod.agent_team_id is distinct from public.get_my_agent_team_id() then
    raise exception '越权拦截：代理管理员仅可为本团队商家商品生成测试评价';
  end if;

  v_rating := coalesce(p_rating, case when random() < 0.8 then 5 else 4 end);
  if v_rating < 1 or v_rating > 5 then
    v_rating := 5;
  end if;

  v_comment := nullif(trim(coalesce(p_comment, '')), '');
  if v_comment is null then
    v_comment := v_comments[1 + floor(random() * array_length(v_comments, 1))::integer];
  end if;

  v_reviewer_label :=
    v_prefixes[1 + floor(random() * array_length(v_prefixes, 1))::integer]
    || ' #' || lpad((1000 + floor(random() * 9000)::integer)::text, 4, '0');

  perform set_config('app.allow_test_review_seed', 'true', true);

  insert into public.product_reviews (
    product_id,
    order_id,
    buyer_id,
    merchant_id,
    rating,
    comment,
    is_visible,
    is_test_data,
    test_reviewer_label,
    moderation_status
  )
  values (
    p_product_id,
    null,
    null,
    v_prod.merchant_id,
    v_rating,
    v_comment,
    true,
    true,
    v_reviewer_label,
    'approved'
  )
  returning * into v_review;

  perform set_config('app.allow_test_review_seed', 'false', true);

  return jsonb_build_object(
    'success', true,
    'review', to_jsonb(v_review)
  );
end;
$$;

revoke all on function public.generate_test_product_review(uuid, integer, text) from public;
grant execute on function public.generate_test_product_review(uuid, integer, text) to authenticated;

-- 一键清理指定商品的全部测试评价（保留全部真实买家评价）
create or replace function public.clear_test_product_reviews(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_prod record;
  v_deleted integer := 0;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  v_role := public.get_my_role();
  if v_role not in ('super_admin', 'agent_admin', 'merchant') then
    raise exception '权限不足：无权清理测试评价';
  end if;

  select p.id, p.merchant_id, m.agent_team_id
  into v_prod
  from public.products p
  join public.merchants m on m.id = p.merchant_id
  where p.id = p_product_id;

  if not found then
    raise exception '商品不存在';
  end if;

  if v_role = 'merchant' and v_prod.merchant_id <> public.get_my_merchant_id() then
    raise exception '越权拦截：商家仅可清理自己店铺的测试评价';
  end if;

  if v_role = 'agent_admin' and v_prod.agent_team_id is distinct from public.get_my_agent_team_id() then
    raise exception '越权拦截：代理管理员仅可清理本团队商家的测试评价';
  end if;

  delete from public.product_reviews
  where product_id = p_product_id
    and is_test_data = true;

  get diagnostics v_deleted = row_count;

  return jsonb_build_object(
    'success', true,
    'deleted_count', v_deleted
  );
end;
$$;

revoke all on function public.clear_test_product_reviews(uuid) from public;
grant execute on function public.clear_test_product_reviews(uuid) to authenticated;

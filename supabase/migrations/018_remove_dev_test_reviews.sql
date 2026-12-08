-- ============================================================================
-- 大马优品 MYYouPin · 018: 彻底移除开发测试评价工具并恢复严格实单评价约束
-- ============================================================================

-- 1. 清理任何残留的测试评价记录（同步触发 trg_sync_product_rating_stats 恢复真实评分统计）
delete from public.product_reviews
where is_test_data = true
   or order_id is null
   or buyer_id is null;

-- 2. 移除测试评价生成与清理 RPC
revoke all on function public.generate_test_product_review(uuid, integer, text) from authenticated;
revoke all on function public.clear_test_product_reviews(uuid) from authenticated;
drop function if exists public.generate_test_product_review(uuid, integer, text);
drop function if exists public.clear_test_product_reviews(uuid);

-- 3. 恢复严格实单评价字段约束与索引清理
drop index if exists public.idx_product_reviews_test_flag;

alter table public.product_reviews
  drop constraint if exists chk_product_reviews_real_or_test;

alter table public.product_reviews
  alter column order_id set not null,
  alter column buyer_id set not null;

alter table public.product_reviews
  drop column if exists is_test_data,
  drop column if exists test_reviewer_label;

-- 4. 恢复 protect_review_fields()：仅允许真实已购买家发表评价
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

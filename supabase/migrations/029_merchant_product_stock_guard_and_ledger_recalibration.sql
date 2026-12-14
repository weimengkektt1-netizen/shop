-- ============================================================================
-- 大马优品 MYYouPin · 029:
--   1. 数据库层禁止商家直接新建商品（仅允许超级管理员或选品库采购 RPC 创建）
--   2. 数据库层保护 products.stock_qty 与 product_variants.stock_qty，
--      禁止商家通过直连 API 手动修改库存（仅允许选品库采购、订单扣减/退回或超级管理员）
--   3. 校准历史双钱包分桶流水 balance_after_myr 快照，与进货/收益双钱包余额完全对齐
-- 说明：本迁移幂等安全，不影响买家下单/取消、选品库采购或管理员操作。
-- ============================================================================

-- 1. 收紧 public.products 的直接 INSERT RLS 策略：仅允许 super_admin 直接插入
--    （商家通过 SECURITY DEFINER 的 purchase_sourcing_products 采购时不受影响）
drop policy if exists "products_merchant_or_super_admin_insert" on public.products;
drop policy if exists "products_super_admin_only_insert" on public.products;

create policy "products_super_admin_only_insert"
on public.products for insert
with check (public.get_my_role() = 'super_admin');

-- 2. 保护 public.products.stock_qty 不被商家直接篡改
create or replace function public.protect_product_stock_from_merchant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
begin
  if current_setting('app.allow_actual_sales_sync', true) = 'true'
     or current_setting('app.allow_sourcing_purchase', true) = 'true' then
    return new;
  end if;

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
  if public.get_my_role() = 'super_admin' then
    return new;
  end if;

  if new.stock_qty is distinct from old.stock_qty then
    raise exception '安全限制：商家不可手动修改商品库存，库存仅可通过选品库采购或订单流转自动变更';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_product_stock_from_merchant on public.products;
create trigger trg_protect_product_stock_from_merchant
  before update on public.products
  for each row execute function public.protect_product_stock_from_merchant();

-- 3. 保护 public.product_variants.stock_qty 不被商家直接篡改或虚构初始库存
create or replace function public.protect_variant_stock_from_merchant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
begin
  if current_setting('app.allow_actual_sales_sync', true) = 'true'
     or current_setting('app.allow_sourcing_purchase', true) = 'true' then
    return new;
  end if;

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
  if public.get_my_role() = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.stock_qty := 0;
    return new;
  end if;

  if new.stock_qty is distinct from old.stock_qty
     and not (new.is_active = false and new.stock_qty = 0) then
    raise exception '安全限制：商家不可手动修改规格库存，库存仅可通过选品库采购或订单流转自动变更';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_variant_stock_from_merchant on public.product_variants;
create trigger trg_protect_variant_stock_from_merchant
  before insert or update on public.product_variants
  for each row execute function public.protect_variant_stock_from_merchant();

-- 4. 校准双钱包分桶流水 balance_after_myr（仅当该用户该钱包分桶流水累计额与钱包现存余额完全吻合时重算，幂等安全）
do $$
declare
  v_bucket_rec record;
begin
  for v_bucket_rec in
    select
      t.user_id,
      t.wallet_bucket,
      sum(t.amount_myr) as net_sum,
      case
        when t.wallet_bucket = 'earnings' then w.earnings_balance_myr
        else w.balance_myr
      end as current_bucket_balance
    from public.wallet_transactions t
    join public.wallets w on w.user_id = t.user_id
    group by t.user_id, t.wallet_bucket, w.earnings_balance_myr, w.balance_myr
    having sum(t.amount_myr) = case
      when t.wallet_bucket = 'earnings' then w.earnings_balance_myr
      else w.balance_myr
    end
  loop
    with ordered as (
      select
        id,
        sum(amount_myr) over (
          partition by user_id, wallet_bucket
          order by created_at asc, id asc
        ) as running_balance
      from public.wallet_transactions
      where user_id = v_bucket_rec.user_id
        and wallet_bucket = v_bucket_rec.wallet_bucket
    )
    update public.wallet_transactions wt
    set balance_after_myr = ordered.running_balance
    from ordered
    where wt.id = ordered.id
      and wt.balance_after_myr is distinct from ordered.running_balance;
  end loop;
end $$;

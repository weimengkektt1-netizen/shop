-- ============================================================================
-- 大马优品 MYYouPin · 034:
--   1. 将全站商品分类调整为指定的 9 个精简一级分类：
--      美妆品、美食饮品、女装、男装、幼儿服饰、婴儿用品、运动器材、办公用品、生活用品。
--      其余分类安全删除前，先把其下原有商城商品与选品库商品归并至「生活用品」，零商品丢失。
--   2. 新增 delete_sourcing_product(p_product_id uuid) 受控 RPC：
--      允许活跃的 super_admin / agent_admin 安全删除选品库商品，
--      在事务内安全解除已有店铺商品的 sourcing_product_id 外键关联（不影响商家已购店铺商品与历史订单快照），
--      并记录操作审计日志。
-- ============================================================================

do $$
declare
  v_home_id uuid;
  v_keep_slugs text[] := array[
    'beauty-cosmetics',
    'nanyang-food',
    'womenswear',
    'menswear',
    'kids-clothing',
    'baby-products',
    'sports-equipment',
    'office-supplies',
    'home-living'
  ];
begin
  -- 1. 确保指定的 9 个一级分类存在并更新名称、排序与封面图
  insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
  values
    (null, '美妆品',   'beauty-cosmetics', 'sparkles',  'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=600&q=80', 1, true, 1),
    (null, '美食饮品', 'nanyang-food',     'coffee',    'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80', 2, true, 1),
    (null, '女装',     'womenswear',       'shirt',     'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=600&q=80', 3, true, 1),
    (null, '男装',     'menswear',         'shirt',     'https://images.unsplash.com/photo-1617137984095-74e4e5e3613f?auto=format&fit=crop&w=600&q=80', 4, true, 1),
    (null, '幼儿服饰', 'kids-clothing',    'shirt',     'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=600&q=80', 5, true, 1),
    (null, '婴儿用品', 'baby-products',    'baby',      'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=600&q=80', 6, true, 1),
    (null, '运动器材', 'sports-equipment', 'dumbbell',  'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=600&q=80', 7, true, 1),
    (null, '办公用品', 'office-supplies',  'briefcase', 'https://images.unsplash.com/photo-1497032628192-86f99bcd76bc?auto=format&fit=crop&w=600&q=80', 8, true, 1),
    (null, '生活用品', 'home-living',      'home',      'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=600&q=80', 9, true, 1)
  on conflict (slug) do update set
    parent_id = null,
    name = excluded.name,
    icon = excluded.icon,
    image_url = coalesce(nullif(public.categories.image_url, ''), excluded.image_url),
    sort_order = excluded.sort_order,
    is_active = true,
    level = 1;

  select id into v_home_id from public.categories where slug = 'home-living';

  -- 2. 先将待移除分类下的商城商品安全迁移至「生活用品」
  update public.products p
  set category_id = v_home_id
  from public.categories c
  where p.category_id = c.id
    and not (c.slug = any(v_keep_slugs));

  -- 3. 先将待移除分类下的选品库商品安全迁移至「生活用品」
  update public.sourcing_products sp
  set category_id = v_home_id
  from public.categories c
  where sp.category_id = c.id
    and not (c.slug = any(v_keep_slugs));

  -- 4. 删除 9 个保留分类以外的其余全部旧分类
  delete from public.categories
  where parent_id is not null
    and not (slug = any(v_keep_slugs));

  delete from public.categories
  where not (slug = any(v_keep_slugs));
end;
$$;

-- 5. 选品库商品删除 RPC（支持 super_admin / agent_admin，安全绕过已购店铺商品的防篡改外键触发器并留痕审计）
create or replace function public.delete_sourcing_product(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_role text := public.get_my_role();
  v_account_status public.account_status;
  v_product public.sourcing_products%rowtype;
begin
  if v_actor_id is null then
    raise exception '请先登录后再操作';
  end if;

  select account_status into v_account_status
  from public.profiles
  where id = v_actor_id;

  if v_role not in ('super_admin', 'agent_admin') or v_account_status is distinct from 'active' then
    raise exception '权限不足：仅启用状态的超级管理员或代理管理员可删除选品库商品';
  end if;

  select * into v_product
  from public.sourcing_products
  where id = p_product_id
  for update;

  if not found then
    raise exception '选品库商品不存在或已被删除';
  end if;

  -- 允许 ON DELETE SET NULL 解除已采购店铺商品的 sourcing_product_id 关联，保留商家自有商品与库存不受影响
  perform set_config('app.allow_sourcing_purchase', 'true', true);

  delete from public.sourcing_products
  where id = p_product_id;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    v_actor_id,
    'sourcing_product_deleted',
    'sourcing_product',
    p_product_id::text,
    '删除选品库商品：' || v_product.name,
    jsonb_build_object(
      'sku', coalesce(v_product.sku, ''),
      'actor_role', v_role,
      'status_before_delete', v_product.status
    )
  );

  return jsonb_build_object(
    'success', true,
    'deleted_id', p_product_id,
    'name', v_product.name
  );
end;
$$;

revoke all on function public.delete_sourcing_product(uuid) from public;
grant execute on function public.delete_sourcing_product(uuid) to authenticated;

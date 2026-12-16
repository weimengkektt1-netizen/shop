-- ============================================================================
-- 大马优品 MYYouPin · 033:
--   精简全站商品分类：将原本 92 个繁杂的一二级分类合并为 10 个清晰扁平的一级分类，
--   同时安全迁移所有商城商品 (products) 与选品库商品 (sourcing_products) 的分类归属，
--   并自动补齐男装/女装店铺未分类商品的分类，确保零商品丢失、零断链。
-- ============================================================================

do $$
declare
  v_food_id uuid;
  v_elec_id uuid;
  v_watch_id uuid;
  v_acc_id uuid;
  v_kitchen_id uuid;
  v_home_id uuid;
  v_beauty_id uuid;
  v_men_id uuid;
  v_women_id uuid;
  v_fashion_id uuid;
  v_keep_slugs text[] := array[
    'nanyang-food',
    'electronics',
    'smartwatches',
    'gadget-acesories',
    'kitchen',
    'home-living',
    'beauty-cosmetics',
    'menswear',
    'womenswear',
    'fashion'
  ];
begin
  -- 1. 确保 10 个精简一级分类全部存在并拥有规范名称、排序与封面图
  insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
  values
    (null, '美食饮品', 'nanyang-food', 'coffee', 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80', 1, true, 1),
    (null, '数码家电', 'electronics', 'smartphone', 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=600&q=80', 2, true, 1),
    (null, '智能手表', 'smartwatches', 'watch', 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=600&q=80', 3, true, 1),
    (null, '数码配件', 'gadget-acesories', 'tag', 'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=600&q=80', 4, true, 1),
    (null, '厨房用品', 'kitchen', 'utensils', 'https://down-my.img.susercontent.com/file/my-11134207-820l8-mvzpg86qiosk6f@resize_w450_nl.webp', 5, true, 1),
    (null, '居家生活', 'home-living', 'home', 'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=600&q=80', 6, true, 1),
    (null, '美妆护肤', 'beauty-cosmetics', 'sparkles', 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=600&q=80', 7, true, 1),
    (null, '男装', 'menswear', 'shirt', 'https://images.unsplash.com/photo-1617137984095-74e4e5e3613f?auto=format&fit=crop&w=600&q=80', 8, true, 1),
    (null, '女装', 'womenswear', 'shirt', 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=600&q=80', 9, true, 1),
    (null, '箱包鞋饰', 'fashion', 'shopping-bag', 'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=600&q=80', 10, true, 1)
  on conflict (slug) do update set
    parent_id = null,
    name = excluded.name,
    icon = excluded.icon,
    image_url = coalesce(nullif(public.categories.image_url, ''), excluded.image_url),
    sort_order = excluded.sort_order,
    is_active = true,
    level = 1;

  select id into v_food_id from public.categories where slug = 'nanyang-food';
  select id into v_elec_id from public.categories where slug = 'electronics';
  select id into v_watch_id from public.categories where slug = 'smartwatches';
  select id into v_acc_id from public.categories where slug = 'gadget-acesories';
  select id into v_kitchen_id from public.categories where slug = 'kitchen';
  select id into v_home_id from public.categories where slug = 'home-living';
  select id into v_beauty_id from public.categories where slug = 'beauty-cosmetics';
  select id into v_men_id from public.categories where slug = 'menswear';
  select id into v_women_id from public.categories where slug = 'womenswear';
  select id into v_fashion_id from public.categories where slug = 'fashion';

  -- 2. 先将子分类与合并分类下的商城商品 (products) 安全归并到对应的精简一级分类
  update public.products p
  set category_id = case
    when c.slug in ('home-cookware-tableware', 'home-kitchen-storage') then v_kitchen_id
    when c.slug = 'fashion-menswear' then v_men_id
    when c.slug = 'fashion-womenswear' then v_women_id
    when c.slug = 'beauty-care' or pcat.slug = 'beauty-care' then v_beauty_id
    when pcat.slug = 'nanyang-food' then v_food_id
    when pcat.slug = 'electronics' then v_elec_id
    when pcat.slug = 'home-living' then v_home_id
    when pcat.slug = 'fashion' then v_fashion_id
    else v_home_id
  end
  from public.categories c
  left join public.categories pcat on pcat.id = c.parent_id
  where p.category_id = c.id
    and not (c.slug = any(v_keep_slugs));

  -- 3. 同步归并选品库商品 (sourcing_products) 到对应的精简一级分类
  update public.sourcing_products sp
  set category_id = case
    when c.slug in ('home-cookware-tableware', 'home-kitchen-storage') then v_kitchen_id
    when c.slug = 'fashion-menswear' then v_men_id
    when c.slug = 'fashion-womenswear' then v_women_id
    when c.slug = 'beauty-care' or pcat.slug = 'beauty-care' then v_beauty_id
    when pcat.slug = 'nanyang-food' then v_food_id
    when pcat.slug = 'electronics' then v_elec_id
    when pcat.slug = 'home-living' then v_home_id
    when pcat.slug = 'fashion' then v_fashion_id
    else v_home_id
  end
  from public.categories c
  left join public.categories pcat on pcat.id = c.parent_id
  where sp.category_id = c.id
    and not (c.slug = any(v_keep_slugs));

  -- 4. 补齐此前男装/女装直营店中 category_id 为 NULL 的商品归属
  update public.products p
  set category_id = v_men_id
  from public.merchants m
  where p.merchant_id = m.id
    and p.category_id is null
    and (m.store_name ilike '%男装%' or m.store_name ilike '%Urban Gent%');

  update public.products p
  set category_id = v_women_id
  from public.merchants m
  where p.merchant_id = m.id
    and p.category_id is null
    and (m.store_name ilike '%女装%' or m.store_name ilike '%Velvet Lady%');

  -- 5. 删除所有繁杂的二级子分类及未使用的多余分类，仅保留 10 个精简一级分类
  delete from public.categories
  where parent_id is not null
    and not (slug = any(v_keep_slugs));

  delete from public.categories
  where not (slug = any(v_keep_slugs));
end;
$$;

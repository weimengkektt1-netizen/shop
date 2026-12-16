-- ============================================================================
-- 大马优品 MYYouPin · 035:
--   仅针对「生活用品（home-living）」新增 6 个二级细分分类，
--   不改动其余 8 个一级主分类：
--     1. 生活用品 / 床垫与沙发        (home-mattress-sofa)
--     2. 生活用品 / 床品枕被与蚊帐    (home-bedding-pillows)
--     3. 生活用品 / 地毯与坐垫        (home-carpets-rugs)
--     4. 生活用品 / 厨房与餐具        (home-kitchenware)
--     5. 生活用品 / 数码与小家电      (home-gadgets-appliances)
--     6. 生活用品 / 日用清洁与百货    (home-daily-care)
-- ============================================================================

do $$
declare
  v_home_id uuid;
begin
  select id into v_home_id
  from public.categories
  where slug = 'home-living'
  limit 1;

  if v_home_id is null then
    raise exception 'Parent category home-living not found';
  end if;

  insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
  values
    (v_home_id, '床垫与沙发',     'home-mattress-sofa',      'bed',      'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80', 1, true, 2),
    (v_home_id, '床品枕被与蚊帐', 'home-bedding-pillows',    'moon',     'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=600&q=80', 2, true, 2),
    (v_home_id, '地毯与坐垫',     'home-carpets-rugs',       'grid',     'https://images.unsplash.com/photo-1600166898405-da9535204843?auto=format&fit=crop&w=600&q=80', 3, true, 2),
    (v_home_id, '厨房与餐具',     'home-kitchenware',        'utensils', 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=600&q=80', 4, true, 2),
    (v_home_id, '数码与小家电',   'home-gadgets-appliances', 'cpu',      'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=600&q=80', 5, true, 2),
    (v_home_id, '日用清洁与百货', 'home-daily-care',         'sparkles', 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?auto=format&fit=crop&w=600&q=80', 6, true, 2)
  on conflict (slug) do update set
    parent_id = excluded.parent_id,
    name = excluded.name,
    icon = excluded.icon,
    image_url = coalesce(nullif(public.categories.image_url, ''), excluded.image_url),
    sort_order = excluded.sort_order,
    is_active = true,
    level = 2;
end;
$$;

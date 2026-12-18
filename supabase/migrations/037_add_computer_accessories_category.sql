-- ============================================================================
-- 大马优品 MYYouPin · 037:
--   新增一级主分类「电脑配件 (computer-accessories)」。
-- ============================================================================

insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
values (
  null,
  '电脑配件',
  'computer-accessories',
  'laptop',
  'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=600&q=80',
  11,
  true,
  1
)
on conflict (slug) do update set
  parent_id = null,
  name = excluded.name,
  icon = excluded.icon,
  image_url = coalesce(nullif(public.categories.image_url, ''), excluded.image_url),
  sort_order = excluded.sort_order,
  is_active = true,
  level = 1;

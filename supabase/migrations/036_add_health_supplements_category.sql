-- ============================================================================
-- 大马优品 MYYouPin · 036:
--   新增一级主分类「养生与保健品 (health-supplements)」。
-- ============================================================================

insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
values (
  null,
  '养生与保健品',
  'health-supplements',
  'heart-pulse',
  'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=600&q=80',
  10,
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

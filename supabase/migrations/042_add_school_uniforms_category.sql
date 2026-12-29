-- ============================================================================
-- 大马优品 MYYouPin · 042:
--   新增一级主分类「校服 (school-uniforms)」。
-- ============================================================================

insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
values (
  null,
  '校服',
  'school-uniforms',
  'shirt',
  'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=600&q=80',
  13,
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

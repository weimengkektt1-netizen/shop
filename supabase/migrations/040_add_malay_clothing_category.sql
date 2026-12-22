-- ============================================================================
-- 大马优品 MYYouPin · 040:
--   新增一级主分类「马来服装 (malay-clothing)」。
-- ============================================================================

insert into public.categories (parent_id, name, slug, icon, image_url, sort_order, is_active, level)
values (
  null,
  '马来服装',
  'malay-clothing',
  'shirt',
  'https://images.unsplash.com/photo-1583391733956-6c78276477e2?auto=format&fit=crop&w=600&q=80',
  12,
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

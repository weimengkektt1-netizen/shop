-- Add top-level Smartwatches (智能手表) category.

insert into public.categories (
  parent_id, name, slug, icon, image_url, sort_order, is_active, level
)
values (
  null,
  '智能手表',
  'smartwatches',
  'watch',
  'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=600&q=80',
  13,
  true,
  1
)
on conflict (slug) do nothing;

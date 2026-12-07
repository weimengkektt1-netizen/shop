-- ============================================================================
-- 大马优品 MYYouPin · Phase 2: 初始平台设置与马来西亚精选类目种子数据
-- ============================================================================

insert into public.platform_settings (
  id,
  platform_name,
  default_currency,
  free_shipping_threshold_myr,
  west_my_shipping_fee_myr,
  east_my_shipping_fee_myr,
  platform_commission_pct,
  support_email,
  maintenance_mode
)
values (
  1,
  '大马优品 MYYouPin',
  'MYR',
  69.00,
  8.00,
  15.00,
  5.00,
  'support@myyoupin.my',
  false
)
on conflict (id) do nothing;

insert into public.categories (name, slug, icon, image_url, sort_order, is_active)
values
  ('南洋美食与茶叶', 'nanyang-food', 'coffee', 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80', 1, true),
  ('数码与智能家电', 'electronics', 'smartphone', 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=600&q=80', 2, true),
  ('美妆护肤个护', 'beauty-care', 'sparkles', 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=600&q=80', 3, true),
  ('居家生活好物', 'home-living', 'home', 'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=600&q=80', 4, true),
  ('服饰箱包鞋履', 'fashion', 'shirt', 'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=600&q=80', 5, true),
  ('滋补养生保健', 'wellness', 'heart-pulse', 'https://images.unsplash.com/photo-1512069772995-ec65ed45afd6?auto=format&fit=crop&w=600&q=80', 6, true)
on conflict (slug) do nothing;

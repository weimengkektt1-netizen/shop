-- Expand the marketplace taxonomy while keeping its existing two-level structure.

insert into public.categories (
  name, slug, icon, image_url, sort_order, is_active, level
)
values
  ('母婴与儿童', 'mother-baby', 'baby', null, 7, true, 1),
  ('宠物用品', 'pet-supplies', 'paw-print', null, 8, true, 1),
  ('运动户外', 'sports-outdoors', 'dumbbell', null, 9, true, 1),
  ('汽车摩托', 'auto-moto', 'car', null, 10, true, 1),
  ('办公文具与书籍', 'office-stationery', 'book-open', null, 11, true, 1),
  ('玩具与游戏', 'toys-games', 'puzzle', null, 12, true, 1)
on conflict (slug) do nothing;

with category_tree (parent_slug, name, slug, sort_order) as (
  values
    ('nanyang-food', '咖啡与冲调饮品', 'food-coffee-drinks', 1),
    ('nanyang-food', '茶叶与茶具', 'food-tea', 2),
    ('nanyang-food', '零食与糖果', 'food-snacks', 3),
    ('nanyang-food', '酱料与香料', 'food-sauces-spices', 4),
    ('nanyang-food', '烘焙与料理食材', 'food-baking-ingredients', 5),
    ('nanyang-food', '干货与本地特产', 'food-dried-local-specialties', 6),
    ('nanyang-food', '礼盒与伴手礼', 'food-gift-sets', 7),

    ('electronics', '手机与平板', 'electronics-phones-tablets', 1),
    ('electronics', '电脑与周边', 'electronics-computers', 2),
    ('electronics', '耳机与音响', 'electronics-audio', 3),
    ('electronics', '充电器与线材', 'electronics-chargers-cables', 4),
    ('electronics', '智能家居', 'electronics-smart-home', 5),
    ('electronics', '家用电器', 'electronics-home-appliances', 6),
    ('electronics', '摄影与影像设备', 'electronics-photography', 7),

    ('beauty-care', '护肤与面部护理', 'beauty-skincare', 1),
    ('beauty-care', '彩妆与化妆工具', 'beauty-makeup', 2),
    ('beauty-care', '防晒与晒后护理', 'beauty-suncare', 3),
    ('beauty-care', '洁面与卸妆', 'beauty-cleansing', 4),
    ('beauty-care', '身体护理', 'beauty-body-care', 5),
    ('beauty-care', '洗发护发', 'beauty-hair-care', 6),
    ('beauty-care', '香水与香氛', 'beauty-fragrance', 7),

    ('home-living', '厨房用品与收纳', 'home-kitchen-storage', 1),
    ('home-living', '锅具与餐具', 'home-cookware-tableware', 2),
    ('home-living', '家居收纳', 'home-storage', 3),
    ('home-living', '床上用品与布艺', 'home-bedding-textiles', 4),
    ('home-living', '家居装饰', 'home-decor', 5),
    ('home-living', '清洁用品', 'home-cleaning', 6),
    ('home-living', '卫浴用品', 'home-bathroom', 7),

    ('fashion', '女装', 'fashion-womenswear', 1),
    ('fashion', '男装', 'fashion-menswear', 2),
    ('fashion', '鞋履', 'fashion-shoes', 3),
    ('fashion', '箱包与行李', 'fashion-bags-luggage', 4),
    ('fashion', '服饰配件', 'fashion-accessories', 5),
    ('fashion', '手表与饰品', 'fashion-watches-jewelry', 6),
    ('fashion', '穆斯林时尚服饰', 'fashion-modest-wear', 7),

    ('wellness', '维生素与营养补充', 'wellness-vitamins-supplements', 1),
    ('wellness', '传统养生与草本', 'wellness-traditional-herbal', 2),
    ('wellness', '运动营养', 'wellness-sports-nutrition', 3),
    ('wellness', '健康检测与护理仪器', 'wellness-health-devices', 4),
    ('wellness', '口腔护理', 'wellness-oral-care', 5),
    ('wellness', '睡眠与放松', 'wellness-sleep-relaxation', 6),

    ('mother-baby', '喂养与奶瓶用品', 'mother-baby-feeding', 1),
    ('mother-baby', '纸尿裤与湿巾', 'mother-baby-diapers-wipes', 2),
    ('mother-baby', '婴幼儿洗护', 'mother-baby-care', 3),
    ('mother-baby', '孕产妇用品', 'mother-baby-maternity', 4),
    ('mother-baby', '婴童服饰', 'mother-baby-clothing', 5),
    ('mother-baby', '婴儿车与背带', 'mother-baby-strollers-carriers', 6),
    ('mother-baby', '婴儿房与安全用品', 'mother-baby-nursery-safety', 7),

    ('pet-supplies', '宠物主粮与零食', 'pets-food-treats', 1),
    ('pet-supplies', '宠物美容与护理', 'pets-grooming-care', 2),
    ('pet-supplies', '宠物玩具', 'pets-toys', 3),
    ('pet-supplies', '猫砂与清洁用品', 'pets-litter-cleaning', 4),
    ('pet-supplies', '宠物健康用品', 'pets-health', 5),
    ('pet-supplies', '宠物窝与外出用品', 'pets-beds-carriers', 6),

    ('sports-outdoors', '健身与训练器材', 'sports-fitness', 1),
    ('sports-outdoors', '露营与户外装备', 'sports-camping-outdoors', 2),
    ('sports-outdoors', '自行车与骑行', 'sports-cycling', 3),
    ('sports-outdoors', '运动服饰与鞋履', 'sports-apparel-shoes', 4),
    ('sports-outdoors', '球类与球拍运动', 'sports-ball-racquet', 5),
    ('sports-outdoors', '游泳与水上运动', 'sports-water', 6),

    ('auto-moto', '汽车用品与配件', 'auto-car-accessories', 1),
    ('auto-moto', '摩托车用品与配件', 'auto-motorcycle-accessories', 2),
    ('auto-moto', '车载电子与导航', 'auto-electronics-navigation', 3),
    ('auto-moto', '汽车清洁与护理', 'auto-care-cleaning', 4),
    ('auto-moto', '维修与保养零件', 'auto-maintenance-parts', 5),

    ('office-stationery', '文具与书写用品', 'office-stationery-writing', 1),
    ('office-stationery', '学生与校园用品', 'office-school-supplies', 2),
    ('office-stationery', '办公用品与收纳', 'office-supplies-storage', 3),
    ('office-stationery', '打印耗材', 'office-printing-supplies', 4),
    ('office-stationery', '书籍与阅读', 'office-books-reading', 5),

    ('toys-games', '益智与学习玩具', 'toys-educational', 1),
    ('toys-games', '积木与拼装玩具', 'toys-building-blocks', 2),
    ('toys-games', '娃娃与角色玩具', 'toys-dolls-figures', 3),
    ('toys-games', '桌游与卡牌', 'toys-board-games-cards', 4),
    ('toys-games', '遥控与模型玩具', 'toys-remote-control-models', 5),
    ('toys-games', '户外与运动玩具', 'toys-outdoor-sports', 6)
)
insert into public.categories (
  parent_id, name, slug, icon, image_url, sort_order, is_active, level
)
select
  parent.id, category.name, category.slug, 'tag', null, category.sort_order, true, 2
from category_tree category
join public.categories parent on parent.slug = category.parent_slug
where parent.parent_id is null
on conflict (slug) do nothing;

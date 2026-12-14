# 大马优品 MYYouPin · 马来西亚多商家电商平台

面向马来西亚市场（全马配送、马币 `MYR / RM` 计价）的现代极简多商家电商商城。

## 技术栈
- **前端**：React + Vite + Tailwind CSS + React Router + Lucide Icons
- **后端与数据库**：Supabase PostgreSQL + Supabase Auth + Supabase Storage + Supabase Edge Functions (Deno)

---

## 一、核心安全与权限设计

1. **严格的公开注册限制**：
   - 公开注册页（`/register`）仅开放给 **买家（Buyer）** 注册，页面与接口不提供、不信任任何角色参数。
   - 数据库触发器 `public.handle_new_user()` 在 `auth.users` 插入后强制写入 `role = 'buyer'`。
   - 触发器 `public.protect_profile_privileged_columns()` 阻止普通用户或商家通过修改浏览器请求/API 请求篡改 `role` 或 `account_status`。
2. **特权账号服务端开通**：
   - `Agent Admin` 只能由 `Super Admin` 调用 Edge Function `create-agent-admin` 创建，并自动创建对应 `agent_teams`。
   - `Merchant` 只能由 `Super Admin` 或 `Agent Admin` 调用 Edge Function `create-merchant` 创建；若由 `Agent Admin` 调用，服务端会强制从操作者的 `agent_teams` 记录读取 `agent_team_id`，绝不采信前端传入的团队 ID。
3. **12 张核心表全面启用 RLS**：
   - `profiles`, `agent_teams`, `merchants`, `categories`, `products`, `product_images`, `carts`, `cart_items`, `shipping_addresses`, `orders`, `order_items`, `platform_settings`。
4. **事务下单核价 (`place_order` RPC)**：
   - 结账时由数据库函数读取商品实时单价、校验及扣减库存、按商家拆单并写入 `agent_team_id` 快照，防止前端篡改金额或运费。

---

## 二、本地开发与 Supabase 后端部署步骤

### 1. 安装依赖与启动前端
```bash
npm install
npm run dev
```

### 2. 创建 Supabase 项目并配置前端环境变量
复制 `.env.example` 为 `.env`，填入您 Supabase 项目的 **Project URL** 与 **anon public key**（切勿将 `service_role` 密钥写入前端）：
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key
```

### 3. 执行数据库迁移 SQL
在 Supabase Dashboard 的 **SQL Editor** 中，按顺序执行以下 5 个文件：
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls_policies.sql`
3. `supabase/migrations/003_auth_triggers.sql`
4. `supabase/migrations/004_order_rpc.sql`
5. `supabase/migrations/005_seed.sql`

> 已有项目应按顺序执行尚未应用的迁移；`024_sourcing_product_variants.sql` 启用选品商品规格，`025_expand_product_categories.sql` 扩充商品分类及子分类。新项目应按文件名顺序执行 `supabase/migrations/` 下的全部迁移。

### 选品库
- 超级管理员与代理管理员可在右上角「选品库」发布和维护供货商品，并为每个颜色、尺码等规格分别设置进货价、建议销售价、库存、SKU 和规格图片。
- 商家可选定具体规格加入进货车；确认后由数据库事务校验该规格的实时价格、库存和平台钱包余额，扣款并把规格、售价、图片及库存加入商家店铺。
- 进货只使用平台钱包余额；商城商品不会因选品库上架而自动公开，需经商家购买后才加入该商家的商品列表。

### 4. 部署 Edge Functions（用于创建代理管理员与商家账号）
安装 Supabase CLI 并登录后执行：
```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy create-agent-admin
supabase functions deploy create-merchant
supabase functions deploy manage-account-status
```
> 注：Supabase Edge Functions 运行时会自动注入 `SUPABASE_URL`、`SUPABASE_ANON_KEY` 与 `SUPABASE_SERVICE_ROLE_KEY`。

### 5. 初始化首位超级管理员（Super Admin）
1. 在 Supabase Dashboard → **Authentication** → **Users** 中手动添加一个用户，或先通过前台注册一个账号。
2. 在 Supabase **SQL Editor** 中执行以下命令将其提升为 `super_admin`（仅数据库管理员可执行）：
```sql
update public.profiles
set role = 'super_admin', account_status = 'active'
where email = 'your-admin@myyoupin.my';
```
之后即可用该账号登录 `/login`，进入 `/admin` 控制台创建代理管理员、商家、分类及配置全站运费。

---

## 三、目录结构概览
- `src/pages/public/`：首页、商品列表、分类、商品详情、店铺主页、搜索结果、购物车、结账
- `src/pages/auth/`：买家登录、纯买家注册、忘记密码、重置密码
- `src/pages/buyer/`：买家资料、马来西亚收货地址管理、我的订单、订单详情
- `src/pages/merchant/`：商家经营概览、店铺档案、商品管理、发布/编辑商品、库存管理、订单处理、销售分析
- `src/pages/agent/`：代理团队概览、团队商家管理、开通团队商家、商家详情、团队商品、团队订单、销售分析
- `src/pages/admin/`：超级管理员全平台控制台（代理/商家/买家/商品/分类/订单/分析/系统设置）
- `src/pages/sourcing/`：管理员、代理管理员与商家共用的选品库
- `supabase/migrations/` & `supabase/functions/`：完整 PostgreSQL 表结构、RLS 策略、触发器、下单 RPC 与 Edge Functions

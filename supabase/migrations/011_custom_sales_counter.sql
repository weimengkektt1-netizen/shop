-- ============================================================================
-- 大马优品 MYYouPin · Phase 11: Custom Sales Counter（自定义销量管理系统）
-- 原则：真实成交与模拟展示物理分离；真实销量仅由订单事务维护，禁止任何手动篡改。
-- ============================================================================

-- 1. 在 products 上补充 actual_sold_count（与 sold_count 保持同源真实成交，禁止手工篡改）
alter table public.products
  add column if not exists actual_sold_count integer not null default 0 check (actual_sold_count >= 0);

update public.products
set actual_sold_count = coalesce(sold_count, 0)
where actual_sold_count <> coalesce(sold_count, 0);

-- 防止任何人通过直接 INSERT/UPDATE 篡改 products.actual_sold_count 或 sold_count
create or replace function public.protect_product_actual_sold_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
begin
  if current_setting('app.allow_actual_sales_sync', true) = 'true' then
    new.sold_count := new.actual_sold_count;
    return new;
  end if;

  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
  if v_jwt_role = 'service_role' then
    return new;
  end if;
  if auth.uid() is null and v_jwt_role is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.actual_sold_count := 0;
    new.sold_count := 0;
    return new;
  end if;

  if new.actual_sold_count is distinct from old.actual_sold_count
     or new.sold_count is distinct from old.sold_count then
    raise exception '安全限制：真实成交销量 actual_sold_count 仅由系统订单事务自动记录，禁止手动篡改';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_product_actual_sold_count on public.products;
create trigger trg_protect_product_actual_sold_count
  before insert or update on public.products
  for each row execute function public.protect_product_actual_sold_count();

-- 2. 独立表：product_sales_counters（模拟/测试展示配置与真实订单/营收彻底物理隔离）
create table if not exists public.product_sales_counters (
  product_id uuid primary key references public.products(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  display_sold_count integer not null default 0 check (display_sold_count >= 0),
  sales_display_mode text not null default 'actual'
    check (sales_display_mode in ('actual', 'test', 'simulation')),
  enable_sales_counter boolean not null default true,
  auto_increment boolean not null default false,
  increment_interval integer not null default 60 check (increment_interval >= 1),
  increment_amount integer not null default 1 check (increment_amount >= 1),
  last_incremented_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_sales_counters_merchant
  on public.product_sales_counters(merchant_id);

drop trigger if exists trg_product_sales_counters_updated_at on public.product_sales_counters;
create trigger trg_product_sales_counters_updated_at
  before update on public.product_sales_counters
  for each row execute function public.set_updated_at();

-- 确保 merchant_id 始终与 products.merchant_id 一致，且自动记录 updated_by
create or replace function public.enforce_sales_counter_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod_merchant uuid;
begin
  select merchant_id into v_prod_merchant
  from public.products
  where id = new.product_id;

  if v_prod_merchant is null then
    raise exception '商品不存在';
  end if;

  new.merchant_id := v_prod_merchant;
  if auth.uid() is not null and current_setting('app.sales_counter_auto_tick', true) is distinct from 'true' then
    new.updated_by := auth.uid();
  end if;

  if tg_op = 'UPDATE' then
    if (new.auto_increment = true and old.auto_increment = false)
       or (new.increment_interval is distinct from old.increment_interval) then
      if current_setting('app.sales_counter_auto_tick', true) is distinct from 'true' then
        new.last_incremented_at := now();
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_sales_counter_integrity on public.product_sales_counters;
create trigger trg_enforce_sales_counter_integrity
  before insert or update on public.product_sales_counters
  for each row execute function public.enforce_sales_counter_integrity();

-- 3. 独立审计表：product_sales_counter_logs（保留每次修改前后数值、管理员与时间）
create table if not exists public.product_sales_counter_logs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_role text not null default '',
  change_source text not null default 'manual'
    check (change_source in ('manual', 'auto_increment', 'system')),
  prev_display_sold_count integer,
  next_display_sold_count integer,
  prev_mode text,
  next_mode text,
  prev_enabled boolean,
  next_enabled boolean,
  prev_auto_increment boolean,
  next_auto_increment boolean,
  prev_increment_interval integer,
  next_increment_interval integer,
  prev_increment_amount integer,
  next_increment_amount integer,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_counter_logs_product
  on public.product_sales_counter_logs(product_id, created_at desc);

create or replace function public.log_product_sales_counter_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid;
  v_role text;
  v_source text;
  v_note text;
begin
  if current_setting('app.sales_counter_skip_log', true) = 'true' then
    return new;
  end if;

  v_source := case
    when current_setting('app.sales_counter_auto_tick', true) = 'true' then 'auto_increment'
    when auth.uid() is null then 'system'
    else 'manual'
  end;

  v_actor := case
    when v_source = 'auto_increment' then null
    else coalesce(auth.uid(), new.updated_by)
  end;

  if v_actor is not null then
    select role::text into v_role from public.profiles where id = v_actor;
  else
    v_role := 'system';
  end if;

  v_note := coalesce(nullif(current_setting('app.sales_counter_note', true), ''), '');

  if tg_op = 'INSERT' then
    insert into public.product_sales_counter_logs (
      product_id, merchant_id, changed_by, changed_by_role, change_source,
      prev_display_sold_count, next_display_sold_count,
      prev_mode, next_mode,
      prev_enabled, next_enabled,
      prev_auto_increment, next_auto_increment,
      prev_increment_interval, next_increment_interval,
      prev_increment_amount, next_increment_amount,
      note
    )
    values (
      new.product_id, new.merchant_id, v_actor, coalesce(v_role, ''), v_source,
      null, new.display_sold_count,
      null, new.sales_display_mode,
      null, new.enable_sales_counter,
      null, new.auto_increment,
      null, new.increment_interval,
      null, new.increment_amount,
      case when v_note <> '' then v_note else '初始化销量展示配置' end
    );
    return new;
  end if;

  if new.display_sold_count is distinct from old.display_sold_count
     or new.sales_display_mode is distinct from old.sales_display_mode
     or new.enable_sales_counter is distinct from old.enable_sales_counter
     or new.auto_increment is distinct from old.auto_increment
     or new.increment_interval is distinct from old.increment_interval
     or new.increment_amount is distinct from old.increment_amount then
    insert into public.product_sales_counter_logs (
      product_id, merchant_id, changed_by, changed_by_role, change_source,
      prev_display_sold_count, next_display_sold_count,
      prev_mode, next_mode,
      prev_enabled, next_enabled,
      prev_auto_increment, next_auto_increment,
      prev_increment_interval, next_increment_interval,
      prev_increment_amount, next_increment_amount,
      note
    )
    values (
      new.product_id, new.merchant_id, v_actor, coalesce(v_role, ''), v_source,
      old.display_sold_count, new.display_sold_count,
      old.sales_display_mode, new.sales_display_mode,
      old.enable_sales_counter, new.enable_sales_counter,
      old.auto_increment, new.auto_increment,
      old.increment_interval, new.increment_interval,
      old.increment_amount, new.increment_amount,
      case
        when v_note <> '' then v_note
        when v_source = 'auto_increment' then '定时自动递增触发'
        else '后台更新销量展示设置'
      end
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_log_product_sales_counter_change on public.product_sales_counters;
create trigger trg_log_product_sales_counter_change
  after insert or update on public.product_sales_counters
  for each row execute function public.log_product_sales_counter_change();

-- 新商品创建时自动初始化默认 counter（真实销量模式），并为存量商品回填
create or replace function public.init_product_sales_counter()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.sales_counter_skip_log', 'true', true);
  insert into public.product_sales_counters (
    product_id, merchant_id, display_sold_count, sales_display_mode, enable_sales_counter
  )
  values (new.id, new.merchant_id, 0, 'actual', true)
  on conflict (product_id) do nothing;
  perform set_config('app.sales_counter_skip_log', 'false', true);
  return new;
end;
$$;

drop trigger if exists trg_products_init_sales_counter on public.products;
create trigger trg_products_init_sales_counter
  after insert on public.products
  for each row execute function public.init_product_sales_counter();

do $$
begin
  perform set_config('app.sales_counter_skip_log', 'true', true);
  insert into public.product_sales_counters (
    product_id, merchant_id, display_sold_count, sales_display_mode, enable_sales_counter
  )
  select id, merchant_id, 0, 'actual', true
  from public.products
  on conflict (product_id) do nothing;
  perform set_config('app.sales_counter_skip_log', 'false', true);
end $$;

-- 4. 严格启用 4 角色 RLS（禁止仅靠前端隐藏按钮）
alter table public.product_sales_counters enable row level security;
alter table public.product_sales_counter_logs enable row level security;

drop policy if exists "sales_counters_select_scoped" on public.product_sales_counters;
create policy "sales_counters_select_scoped"
on public.product_sales_counters for select
using (
  exists (
    select 1 from public.products p
    join public.merchants m on m.id = p.merchant_id
    where p.id = product_sales_counters.product_id
      and (
        (p.status = 'active' and m.status = 'active')
        or p.merchant_id = public.get_my_merchant_id()
        or public.get_my_role() = 'super_admin'
        or (
          public.get_my_role() = 'agent_admin'
          and m.agent_team_id = public.get_my_agent_team_id()
        )
      )
  )
);

drop policy if exists "sales_counters_insert_scoped" on public.product_sales_counters;
create policy "sales_counters_insert_scoped"
on public.product_sales_counters for insert
with check (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'merchant'
    and merchant_id = public.get_my_merchant_id()
    and exists (
      select 1 from public.products p
      where p.id = product_sales_counters.product_id
        and p.merchant_id = public.get_my_merchant_id()
    )
  )
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.products p
      join public.merchants m on m.id = p.merchant_id
      where p.id = product_sales_counters.product_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

drop policy if exists "sales_counters_update_scoped" on public.product_sales_counters;
create policy "sales_counters_update_scoped"
on public.product_sales_counters for update
using (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'merchant'
    and merchant_id = public.get_my_merchant_id()
  )
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_sales_counters.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
)
with check (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'merchant'
    and merchant_id = public.get_my_merchant_id()
  )
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_sales_counters.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

drop policy if exists "sales_counters_delete_admin" on public.product_sales_counters;
create policy "sales_counters_delete_admin"
on public.product_sales_counters for delete
using (public.get_my_role() = 'super_admin');

-- 审计日志仅限对应权限查看，不允许任何客户端直接篡改/删除
drop policy if exists "sales_counter_logs_select_scoped" on public.product_sales_counter_logs;
create policy "sales_counter_logs_select_scoped"
on public.product_sales_counter_logs for select
using (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'merchant'
    and merchant_id = public.get_my_merchant_id()
  )
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_sales_counter_logs.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

-- 5. 受控保存 RPC（带修改备注与自动写入审计日志）以及自动递增同步 RPC
create or replace function public.save_product_sales_counter(
  p_product_id uuid,
  p_display_sold_count integer,
  p_sales_display_mode text,
  p_enable_sales_counter boolean,
  p_auto_increment boolean,
  p_increment_interval integer,
  p_increment_amount integer,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_prod record;
  v_row public.product_sales_counters%rowtype;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  v_role := public.get_my_role();
  if v_role not in ('super_admin', 'agent_admin', 'merchant') then
    raise exception '权限不足：买家不可修改商品销量设置';
  end if;

  select p.id, p.merchant_id, m.agent_team_id into v_prod
  from public.products p
  join public.merchants m on m.id = p.merchant_id
  where p.id = p_product_id;

  if not found then
    raise exception '商品不存在';
  end if;

  if v_role = 'merchant' and v_prod.merchant_id <> public.get_my_merchant_id() then
    raise exception '越权拦截：商家仅可管理自己店铺的商品销量';
  end if;

  if v_role = 'agent_admin' and v_prod.agent_team_id is distinct from public.get_my_agent_team_id() then
    raise exception '越权拦截：代理管理员仅可管理本团队名下商家的商品销量';
  end if;

  if p_sales_display_mode not in ('actual', 'test', 'simulation') then
    raise exception '无效的展示模式';
  end if;

  if coalesce(p_display_sold_count, -1) < 0 then
    raise exception '展示销量不可为负数';
  end if;
  if coalesce(p_increment_interval, 0) < 1 then
    raise exception '递增间隔必须大于等于 1 分钟';
  end if;
  if coalesce(p_increment_amount, 0) < 1 then
    raise exception '每次递增数量必须大于等于 1';
  end if;

  perform set_config('app.sales_counter_note', trim(coalesce(p_note, '')), true);

  insert into public.product_sales_counters (
    product_id,
    merchant_id,
    display_sold_count,
    sales_display_mode,
    enable_sales_counter,
    auto_increment,
    increment_interval,
    increment_amount,
    last_incremented_at,
    updated_by
  )
  values (
    p_product_id,
    v_prod.merchant_id,
    p_display_sold_count,
    p_sales_display_mode,
    coalesce(p_enable_sales_counter, true),
    coalesce(p_auto_increment, false),
    p_increment_interval,
    p_increment_amount,
    now(),
    v_uid
  )
  on conflict (product_id) do update
  set
    display_sold_count = excluded.display_sold_count,
    sales_display_mode = excluded.sales_display_mode,
    enable_sales_counter = excluded.enable_sales_counter,
    auto_increment = excluded.auto_increment,
    increment_interval = excluded.increment_interval,
    increment_amount = excluded.increment_amount,
    updated_by = v_uid
  returning * into v_row;

  perform set_config('app.sales_counter_note', '', true);

  return jsonb_build_object('success', true, 'counter', to_jsonb(v_row));
end;
$$;

revoke all on function public.save_product_sales_counter(uuid, integer, text, boolean, boolean, integer, integer, text) from public;
grant execute on function public.save_product_sales_counter(uuid, integer, text, boolean, boolean, integer, integer, text) to authenticated;

-- 触发到期的自动递增（供前端访问或定时任务按时间间隔持久化递增，不会修改 actual_sold_count）
create or replace function public.sync_due_sales_counters(p_product_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rec record;
  v_steps integer;
  v_updated integer := 0;
begin
  perform set_config('app.sales_counter_auto_tick', 'true', true);
  perform set_config('app.sales_counter_note', '达到设定递增间隔，系统自动递增展示销量', true);

  for v_rec in
    select *
    from public.product_sales_counters
    where (p_product_id is null or product_id = p_product_id)
      and auto_increment = true
      and enable_sales_counter = true
      and sales_display_mode in ('test', 'simulation')
      and increment_interval >= 1
      and increment_amount >= 1
      and now() >= last_incremented_at + (increment_interval * interval '1 minute')
    for update skip locked
  loop
    v_steps := floor(
      extract(epoch from (now() - v_rec.last_incremented_at)) / (v_rec.increment_interval * 60.0)
    )::integer;

    if v_steps >= 1 then
      update public.product_sales_counters
      set
        display_sold_count = display_sold_count + (v_steps * increment_amount),
        last_incremented_at = last_incremented_at + (v_steps * increment_interval * interval '1 minute')
      where product_id = v_rec.product_id;

      v_updated := v_updated + 1;
    end if;
  end loop;

  perform set_config('app.sales_counter_auto_tick', 'false', true);
  perform set_config('app.sales_counter_note', '', true);
  return v_updated;
end;
$$;

grant execute on function public.sync_due_sales_counters(uuid) to anon, authenticated;

-- 6. 更新订单函数：设置 app.allow_actual_sales_sync 并同步更新 actual_sold_count 与 sold_count
create or replace function public.place_order(
  p_address_id uuid default null,
  p_shipping_snapshot jsonb default '{}'::jsonb,
  p_payment_method text default 'fpx',
  p_notes text default '',
  p_voucher_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_buyer_id uuid;
  v_buyer_status public.account_status;
  v_cart_id uuid;
  v_settings record;
  v_voucher record;
  v_has_voucher boolean := false;
  v_cart_total numeric(12,2) := 0;
  v_total_discount numeric(12,2) := 0;
  v_remaining_discount numeric(12,2) := 0;
  v_order_discount numeric(12,2) := 0;
  v_state text;
  v_is_east boolean;
  v_merchant_rec record;
  v_item_rec record;
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(12,2);
  v_shipping_fee numeric(12,2);
  v_total numeric(12,2);
  v_grand_total numeric(12,2) := 0;
  v_created_orders jsonb := '[]'::jsonb;
  v_order_status public.order_status;
  v_payment_status text;
  v_item_count integer := 0;
  v_merchant_count integer := 0;
  v_merchant_idx integer := 0;
  v_wallet public.wallets%rowtype;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);

  v_buyer_id := auth.uid();
  if v_buyer_id is null then
    raise exception '请先登录后再下单';
  end if;

  select account_status into v_buyer_status from public.profiles where id = v_buyer_id;
  if v_buyer_status is distinct from 'active' then
    raise exception '当前账号状态不可下单';
  end if;

  if p_shipping_snapshot is null or coalesce(p_shipping_snapshot->>'recipient_name', '') = '' then
    raise exception '请提供完整的马来西亚收货地址';
  end if;

  if coalesce(p_shipping_snapshot->>'postcode', '') !~ '^\d{5}$' then
    raise exception '马来西亚邮编必须为 5 位数字';
  end if;

  v_state := coalesce(p_shipping_snapshot->>'state', 'W.P. Kuala Lumpur');
  v_is_east := v_state in ('Sabah', 'Sarawak', 'W.P. Labuan');

  select id into v_cart_id from public.carts where buyer_id = v_buyer_id;
  if v_cart_id is null then
    raise exception '购物车不存在或为空';
  end if;

  select count(*) into v_item_count from public.cart_items where cart_id = v_cart_id;
  if v_item_count = 0 then
    raise exception '购物车为空，无法创建订单';
  end if;

  select coalesce(sum(p.price_myr * ci.quantity), 0), count(distinct p.merchant_id)
  into v_cart_total, v_merchant_count
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = v_cart_id;

  if nullif(trim(coalesce(p_voucher_code, '')), '') is not null then
    select * into v_voucher
    from public.vouchers
    where upper(code) = upper(trim(p_voucher_code)) and is_active = true
    for update;

    if not found then raise exception '优惠码无效或已停用'; end if;
    if v_voucher.starts_at > now() then raise exception '该优惠券尚未开始生效'; end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at < now() then raise exception '该优惠券已过期'; end if;
    if v_voucher.usage_limit is not null and v_voucher.used_count >= v_voucher.usage_limit then raise exception '该优惠券已被领完'; end if;
    if v_cart_total < v_voucher.min_spend_myr then raise exception '未达到优惠券最低消费门槛 RM %', v_voucher.min_spend_myr; end if;

    if v_voucher.discount_type = 'fixed' then
      v_total_discount := least(v_voucher.discount_value, v_cart_total);
    else
      v_total_discount := round((v_cart_total * v_voucher.discount_value / 100.0)::numeric, 2);
      if v_voucher.max_discount_myr is not null then
        v_total_discount := least(v_total_discount, v_voucher.max_discount_myr);
      end if;
      v_total_discount := least(v_total_discount, v_cart_total);
    end if;

    v_has_voucher := true;
    v_remaining_discount := v_total_discount;
  end if;

  select * into v_settings from public.platform_settings where id = 1;

  if p_payment_method = 'cod' then
    v_order_status := 'processing';
    v_payment_status := 'cod_pending';
  else
    v_order_status := 'paid';
    v_payment_status := 'paid';
  end if;

  for v_merchant_rec in
    select distinct m.id as merchant_id, m.agent_team_id, m.status as merchant_status, m.store_name
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    join public.merchants m on m.id = p.merchant_id
    where ci.cart_id = v_cart_id
  loop
    v_merchant_idx := v_merchant_idx + 1;
    if v_merchant_rec.merchant_status <> 'active' then
      raise exception '商家“%”当前已暂停营业，请先移除相关商品', v_merchant_rec.store_name;
    end if;

    v_subtotal := 0;

    for v_item_rec in
      select ci.id as cart_item_id, ci.quantity, p.id as product_id, p.name, p.price_myr, p.stock_qty, p.status
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
      for update of p
    loop
      if v_item_rec.status <> 'active' then
        raise exception '商品“%”已下架，请先从购物车移除', v_item_rec.name;
      end if;
      if v_item_rec.stock_qty < v_item_rec.quantity then
        raise exception '商品“%”库存不足（仅剩 % 件）', v_item_rec.name, v_item_rec.stock_qty;
      end if;
      v_subtotal := v_subtotal + (v_item_rec.price_myr * v_item_rec.quantity);
    end loop;

    if v_subtotal >= coalesce(v_settings.free_shipping_threshold_myr, 69)
       and coalesce(v_settings.free_shipping_threshold_myr, 69) > 0 then
      v_shipping_fee := 0;
    elsif v_is_east then
      v_shipping_fee := coalesce(v_settings.east_my_shipping_fee_myr, 15);
    else
      v_shipping_fee := coalesce(v_settings.west_my_shipping_fee_myr, 8);
    end if;

    v_order_discount := 0;
    if v_has_voucher and v_cart_total > 0 then
      if v_merchant_idx = v_merchant_count then
        v_order_discount := least(v_remaining_discount, v_subtotal);
      else
        v_order_discount := least(round((v_total_discount * (v_subtotal / v_cart_total))::numeric, 2), v_subtotal);
        v_remaining_discount := greatest(0, v_remaining_discount - v_order_discount);
      end if;
    end if;

    v_total := greatest(0, v_subtotal - v_order_discount) + v_shipping_fee;
    v_grand_total := v_grand_total + v_total;
    v_order_number := 'MY-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    insert into public.orders (
      order_number, buyer_id, merchant_id, agent_team_id, shipping_address_id,
      shipping_snapshot, payment_method, payment_status, order_status,
      subtotal_myr, shipping_fee_myr, discount_myr, voucher_code, total_myr, notes
    )
    values (
      v_order_number, v_buyer_id, v_merchant_rec.merchant_id, v_merchant_rec.agent_team_id, p_address_id,
      p_shipping_snapshot, coalesce(p_payment_method, 'fpx'), v_payment_status, v_order_status,
      v_subtotal, v_shipping_fee, v_order_discount,
      case when v_has_voucher then upper(v_voucher.code) else null end,
      v_total, coalesce(p_notes, '')
    )
    returning id into v_order_id;

    for v_item_rec in
      select ci.quantity, p.id as product_id, p.name, p.price_myr
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id and p.merchant_id = v_merchant_rec.merchant_id
    loop
      insert into public.order_items (
        order_id, product_id, merchant_id, product_name_snapshot,
        unit_price_myr, quantity, line_total_myr
      )
      values (
        v_order_id, v_item_rec.product_id, v_merchant_rec.merchant_id, v_item_rec.name,
        v_item_rec.price_myr, v_item_rec.quantity, v_item_rec.price_myr * v_item_rec.quantity
      );

      update public.products
      set stock_qty = stock_qty - v_item_rec.quantity,
          actual_sold_count = actual_sold_count + v_item_rec.quantity,
          sold_count = actual_sold_count + v_item_rec.quantity
      where id = v_item_rec.product_id;
    end loop;

    v_created_orders := v_created_orders || jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'merchant_id', v_merchant_rec.merchant_id,
      'total_myr', v_total
    );
  end loop;

  if p_payment_method = 'wallet' then
    insert into public.wallets (user_id) values (v_buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_buyer_id for update;

    if v_wallet.balance_myr < v_grand_total then
      raise exception '钱包余额不足（当前 RM %，本单应付 RM %），请先充值或更换其他支付方式', v_wallet.balance_myr, v_grand_total;
    end if;

    update public.wallets
    set balance_myr = balance_myr - v_grand_total,
        total_spent_myr = total_spent_myr + v_grand_total
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, note, created_by
    )
    values (
      v_buyer_id, 'purchase', -v_grand_total, v_wallet.balance_myr, 'order',
      '钱包余额结账消费（共 ' || v_merchant_count || ' 笔订单）', v_buyer_id
    );
  end if;

  if v_has_voucher then
    update public.vouchers set used_count = used_count + 1 where id = v_voucher.id;
  end if;

  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object('success', true, 'orders', v_created_orders);
end;
$$;

create or replace function public.cancel_buyer_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_wallet public.wallets%rowtype;
  v_next_pay text;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);

  if auth.uid() is null then raise exception '请先登录'; end if;

  select * into v_order from public.orders where id = p_order_id and buyer_id = auth.uid() for update;
  if not found then raise exception '未找到该订单或无权操作'; end if;

  if v_order.order_status not in ('pending', 'paid') then
    raise exception '商家已开始备货或已发货，当前状态无法直接取消';
  end if;

  for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
    update public.products
    set stock_qty = stock_qty + v_item.quantity,
        actual_sold_count = greatest(0, actual_sold_count - v_item.quantity),
        sold_count = greatest(0, actual_sold_count - v_item.quantity)
    where id = v_item.product_id;
  end loop;

  if v_order.payment_method = 'wallet' and v_order.payment_status = 'paid' then
    insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;

    update public.wallets
    set balance_myr = balance_myr + v_order.total_myr,
        total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.wallet_transactions (
      user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
    )
    values (
      v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
      '买家取消订单，原路退回钱包：' || v_order.order_number, auth.uid()
    );
    v_next_pay := 'refunded';
  elsif v_order.payment_status = 'paid' then
    v_next_pay := 'refund_pending';
  else
    v_next_pay := 'cancelled';
  end if;

  update public.orders set order_status = 'cancelled', payment_status = v_next_pay where id = p_order_id;
  return jsonb_build_object('success', true, 'order_status', 'cancelled', 'payment_status', v_next_pay);
end;
$$;

create or replace function public.admin_process_order(
  p_order_id uuid,
  p_action text,
  p_audit_note text default '',
  p_next_order_status text default null,
  p_courier_name text default null,
  p_tracking_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_wallet public.wallets%rowtype;
  v_note text := trim(coalesce(p_audit_note, ''));
  v_next_status public.order_status;
  v_next_pay text;
begin
  perform set_config('app.allow_actual_sales_sync', 'true', true);

  if auth.uid() is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可执行订单审核操作';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '未找到指定订单'; end if;

  if p_action = 'approve' then
    v_next_status := coalesce(
      nullif(trim(coalesce(p_next_order_status, '')), '')::public.order_status,
      v_order.order_status
    );
    if v_order.order_status = 'cancelled' and v_next_status <> 'cancelled' then
      raise exception '已取消订单不可恢复为正常状态';
    end if;
    update public.orders
    set admin_audit_status = 'approved',
        admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid(),
        order_status = v_next_status,
        payment_status = case
          when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status = 'unpaid' then 'paid'
          else payment_status
        end
    where id = p_order_id;

  elsif p_action = 'flag' then
    update public.orders
    set admin_audit_status = 'flagged',
        admin_audit_note = case when v_note <> '' then v_note else '管理员标记风控待查' end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'reject_cancel' then
    if v_order.order_status <> 'cancelled' then
      for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            actual_sold_count = greatest(0, actual_sold_count - v_item.quantity),
            sold_count = greatest(0, actual_sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
    end if;

    if v_order.payment_method = 'wallet' and v_order.payment_status in ('paid', 'refund_pending') then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;
      update public.wallets
      set balance_myr = balance_myr + v_order.total_myr,
          total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;
      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        '管理员驳回订单，退回钱包：' || v_order.order_number, auth.uid()
      );
      v_next_pay := 'refunded';
    elsif v_order.payment_status = 'paid' then
      v_next_pay := 'refund_pending';
    elsif v_order.payment_status = 'refunded' then
      v_next_pay := 'refunded';
    else
      v_next_pay := 'cancelled';
    end if;

    update public.orders
    set order_status = 'cancelled',
        payment_status = v_next_pay,
        admin_audit_status = 'rejected',
        admin_audit_note = case when v_note <> '' then v_note else '管理员审核驳回并取消订单' end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'mark_refunded' then
    if v_order.payment_method = 'wallet' and v_order.payment_status in ('paid', 'refund_pending') then
      insert into public.wallets (user_id) values (v_order.buyer_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_order.buyer_id for update;
      update public.wallets
      set balance_myr = balance_myr + v_order.total_myr,
          total_spent_myr = greatest(0, total_spent_myr - v_order.total_myr)
      where id = v_wallet.id
      returning * into v_wallet;
      insert into public.wallet_transactions (
        user_id, tx_type, amount_myr, balance_after_myr, reference_type, reference_id, note, created_by
      )
      values (
        v_order.buyer_id, 'refund', v_order.total_myr, v_wallet.balance_myr, 'order', v_order.id,
        '管理员确认退款至钱包：' || v_order.order_number, auth.uid()
      );
    end if;
    update public.orders
    set payment_status = 'refunded',
        order_status = 'cancelled',
        admin_audit_status = case when v_order.admin_audit_status = 'pending_review' then 'approved' else v_order.admin_audit_status end,
        admin_audit_note = case when v_note <> '' then v_note else '管理员已确认退款完成' end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;

  elsif p_action = 'update_status_logistics' then
    v_next_status := coalesce(
      nullif(trim(coalesce(p_next_order_status, '')), '')::public.order_status,
      v_order.order_status
    );
    if v_order.order_status = 'cancelled' and v_next_status <> 'cancelled' then
      raise exception '已取消订单库存已回退，不可直接恢复为非取消状态';
    end if;
    if v_order.order_status <> 'cancelled' and v_next_status = 'cancelled' then
      for v_item in select product_id, quantity from public.order_items where order_id = p_order_id loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            actual_sold_count = greatest(0, actual_sold_count - v_item.quantity),
            sold_count = greatest(0, actual_sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
    end if;
    update public.orders
    set order_status = v_next_status,
        payment_status = case
          when v_next_status = 'cancelled' and payment_status = 'paid' then 'refund_pending'
          when v_next_status = 'cancelled' and payment_status <> 'refunded' then 'cancelled'
          else payment_status
        end,
        courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
        tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
        shipped_at = case when v_next_status = 'shipped' and shipped_at is null then now() else shipped_at end,
        delivered_at = case when v_next_status = 'delivered' and delivered_at is null then now() else delivered_at end,
        admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
        admin_audited_at = now(),
        admin_audited_by = auth.uid()
    where id = p_order_id;
  else
    raise exception '不支持的操作类型: %', p_action;
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, summary, metadata)
  values (
    auth.uid(), 'order_' || p_action, 'order', p_order_id::text,
    '订单处理 (' || p_action || ') · ' || v_order.order_number,
    jsonb_build_object('note', v_note, 'next_status', p_next_order_status)
  );

  return jsonb_build_object('success', true, 'action', p_action);
end;
$$;

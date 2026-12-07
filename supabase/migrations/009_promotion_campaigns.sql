-- ============================================================================
-- 大马优品 MYYouPin · Phase 9: 商品营销与公益运营管理系统
-- 严格分离：
--   1. 真实交易数据：orders / products.sold_count（不可人工篡改）
--   2. 真实买家评价：product_reviews（仅真实购买买家可写）
--   3. 运营活动展示数据：product_campaigns（仅管理员/归属代理可管）
--   4. 官方宣传与公益反馈：campaign_official_updates（明确标识官方/机构身份）
-- ============================================================================

create table if not exists public.product_campaigns (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  campaign_title text not null,
  campaign_badge text not null default '公益扶持',
  promo_summary text not null default '',
  target_sales_qty integer not null default 100 check (target_sales_qty >= 0),
  target_participants integer not null default 100 check (target_participants >= 0),
  charity_org_name text not null default '',
  charity_cause text not null default '',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_campaigns_merchant on public.product_campaigns(merchant_id);
create index if not exists idx_product_campaigns_status_dates on public.product_campaigns(status, starts_at, ends_at);

drop trigger if exists trg_product_campaigns_updated_at on public.product_campaigns;
create trigger trg_product_campaigns_updated_at
  before update on public.product_campaigns
  for each row execute function public.set_updated_at();

create or replace function public.enforce_campaign_ownership_and_merchant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
  v_jwt_role text;
  v_merchant_id uuid;
  v_team_id uuid;
begin
  select p.merchant_id, m.agent_team_id
  into v_merchant_id, v_team_id
  from public.products p
  join public.merchants m on m.id = p.merchant_id
  where p.id = new.product_id;

  if v_merchant_id is null then
    raise exception '未找到关联的商品或商家';
  end if;

  -- 始终从商品主表自动对齐 merchant_id，防止前端伪造
  new.merchant_id := v_merchant_id;

  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );

  if v_jwt_role = 'service_role' or (auth.uid() is null and v_jwt_role is null) then
    return new;
  end if;

  v_role := public.get_my_role();

  if v_role = 'super_admin' then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
    end if;
    return new;
  end if;

  if v_role = 'agent_admin' then
    if v_team_id is distinct from public.get_my_agent_team_id() then
      raise exception '越权拦截：代理管理员只能管理自己团队旗下商家的运营活动';
    end if;
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
    end if;
    return new;
  end if;

  raise exception '权限不足：商家与买家无权创建或修改管理员运营活动';
end;
$$;

drop trigger if exists trg_enforce_campaign_ownership_and_merchant on public.product_campaigns;
create trigger trg_enforce_campaign_ownership_and_merchant
  before insert or update on public.product_campaigns
  for each row execute function public.enforce_campaign_ownership_and_merchant();

create table if not exists public.campaign_official_updates (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.product_campaigns(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  entry_type text not null check (entry_type in ('official_note', 'charity_feedback')),
  author_label text not null,
  content text not null check (length(trim(content)) > 0),
  created_by uuid references public.profiles(id) on delete set null,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_campaign_official_updates_campaign
  on public.campaign_official_updates(campaign_id, created_at desc);

drop trigger if exists trg_campaign_official_updates_updated_at on public.campaign_official_updates;
create trigger trg_campaign_official_updates_updated_at
  before update on public.campaign_official_updates
  for each row execute function public.set_updated_at();

create or replace function public.enforce_official_update_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
  v_jwt_role text;
  v_campaign_product_id uuid;
  v_team_id uuid;
begin
  select c.product_id, m.agent_team_id
  into v_campaign_product_id, v_team_id
  from public.product_campaigns c
  join public.merchants m on m.id = c.merchant_id
  where c.id = new.campaign_id;

  if v_campaign_product_id is null then
    raise exception '关联的运营活动不存在';
  end if;

  new.product_id := v_campaign_product_id;

  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );

  if v_jwt_role = 'service_role' or (auth.uid() is null and v_jwt_role is null) then
    return new;
  end if;

  v_role := public.get_my_role();

  if v_role = 'super_admin' then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
    end if;
    return new;
  end if;

  if v_role = 'agent_admin' then
    if v_team_id is distinct from public.get_my_agent_team_id() then
      raise exception '越权拦截：仅可管理所属代理团队商家的官方宣传与机构反馈';
    end if;
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
    end if;
    return new;
  end if;

  raise exception '权限不足：商家与买家无权发布或修改官方宣传及公益机构反馈';
end;
$$;

drop trigger if exists trg_enforce_official_update_permissions on public.campaign_official_updates;
create trigger trg_enforce_official_update_permissions
  before insert or update on public.campaign_official_updates
  for each row execute function public.enforce_official_update_permissions();

-- 启用 RLS
alter table public.product_campaigns enable row level security;
alter table public.campaign_official_updates enable row level security;

-- product_campaigns RLS 策略
create policy "product_campaigns_select_scoped"
on public.product_campaigns for select
using (
  (
    status = 'active'
    and starts_at <= now()
    and (ends_at is null or ends_at >= now())
  )
  or public.get_my_role() = 'super_admin'
  or merchant_id = public.get_my_merchant_id()
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_campaigns.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

create policy "product_campaigns_admin_or_team_agent_insert"
on public.product_campaigns for insert
with check (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.products p
      join public.merchants m on m.id = p.merchant_id
      where p.id = product_campaigns.product_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

create policy "product_campaigns_admin_or_team_agent_update"
on public.product_campaigns for update
using (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_campaigns.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
)
with check (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_campaigns.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

create policy "product_campaigns_admin_or_team_agent_delete"
on public.product_campaigns for delete
using (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.merchants m
      where m.id = product_campaigns.merchant_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

-- campaign_official_updates RLS 策略
create policy "campaign_official_updates_select_scoped"
on public.campaign_official_updates for select
using (
  (
    is_visible = true
    and exists (
      select 1 from public.product_campaigns c
      where c.id = campaign_official_updates.campaign_id
        and c.status = 'active'
        and c.starts_at <= now()
        and (c.ends_at is null or c.ends_at >= now())
    )
  )
  or public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.product_campaigns c
    where c.id = campaign_official_updates.campaign_id
      and (
        c.merchant_id = public.get_my_merchant_id()
        or (
          public.get_my_role() = 'agent_admin'
          and exists (
            select 1 from public.merchants m
            where m.id = c.merchant_id
              and m.agent_team_id = public.get_my_agent_team_id()
          )
        )
      )
  )
);

create policy "campaign_official_updates_admin_or_team_agent_manage"
on public.campaign_official_updates for all
using (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.product_campaigns c
      join public.merchants m on m.id = c.merchant_id
      where c.id = campaign_official_updates.campaign_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
)
with check (
  public.get_my_role() = 'super_admin'
  or (
    public.get_my_role() = 'agent_admin'
    and exists (
      select 1 from public.product_campaigns c
      join public.merchants m on m.id = c.merchant_id
      where c.id = campaign_official_updates.campaign_id
        and m.agent_team_id = public.get_my_agent_team_id()
    )
  )
);

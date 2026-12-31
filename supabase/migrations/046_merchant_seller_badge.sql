-- ============================================================================
-- 大马优品 MYYouPin · 046:
--   新增商家标签字段 seller_badge（standard = 普通卖家 / verified = 认证卖家）
--   1. public.merchants 新增 seller_badge 列，默认 'standard'（普通卖家）
--   2. 新增 BEFORE UPDATE 触发器保护：仅 super_admin 可修改 seller_badge，防止商家自行提权
-- ============================================================================

alter table public.merchants
  add column if not exists seller_badge text not null default 'standard'
  check (seller_badge in ('standard', 'verified'));

create index if not exists idx_merchants_seller_badge
  on public.merchants(seller_badge);

create or replace function public.protect_merchant_seller_badge()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.seller_badge is distinct from old.seller_badge then
    if auth.uid() is not null and public.get_my_role() <> 'super_admin' then
      raise exception '权限不足：仅超级管理员可修改卖家认证标签';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_merchant_seller_badge on public.merchants;
create trigger trg_protect_merchant_seller_badge
  before update on public.merchants
  for each row execute function public.protect_merchant_seller_badge();

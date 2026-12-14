-- ============================================================================
-- 大马优品 MYYouPin · 027:
--   锁定商家端订单只读权限：商家仅可查看本店订单详情，
--   所有订单状态、物流单号与履约更新统一由超级管理员 (super_admin) 执行。
-- 说明：本迁移幂等安全，不影响买家确认收货/取消订单 (SECURITY DEFINER RPC)
--       或管理员后台订单处理 (admin_process_order)。
-- ============================================================================

-- 1. 收紧 public.orders 的直接 UPDATE RLS 策略：仅允许 super_admin 直接更新
drop policy if exists "orders_merchant_or_super_admin_update" on public.orders;
drop policy if exists "orders_super_admin_only_update" on public.orders;

create policy "orders_super_admin_only_update"
on public.orders for update
using (public.get_my_role() = 'super_admin')
with check (public.get_my_role() = 'super_admin');

-- 2. 禁用商家端批量发货 RPC：禁止商家通过 API 绕过界面修改订单状态或物流
create or replace function public.merchant_batch_ship_orders(p_shipments jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception '权限不足：商家仅可查看订单详情，所有订单状态与物流更新统一由平台管理员操作';
end;
$$;

revoke all on function public.merchant_batch_ship_orders(jsonb) from public;
grant execute on function public.merchant_batch_ship_orders(jsonb) to authenticated;

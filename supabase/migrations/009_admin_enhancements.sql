-- ============================================================================
-- 大马优品 MYYouPin · Phase 9: 超级管理员后台审核与运营管理增强
-- ============================================================================

-- 1. 扩展 orders 表的平台审核字段
alter table public.orders
  add column if not exists admin_audit_status text not null default 'pending_review'
    check (admin_audit_status in ('pending_review', 'approved', 'flagged', 'rejected')),
  add column if not exists admin_audit_note text not null default '',
  add column if not exists admin_audited_at timestamptz,
  add column if not exists admin_audited_by uuid references public.profiles(id) on delete set null;

create index if not exists idx_orders_admin_audit_status
  on public.orders(admin_audit_status, created_at desc);

-- 2. 超级管理员订单审核与流转原子 RPC（严格校验 super_admin 权限并安全处理库存）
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
  v_note text := trim(coalesce(p_audit_note, ''));
  v_next_status public.order_status;
begin
  if auth.uid() is null or public.get_my_role() <> 'super_admin' then
    raise exception '权限不足：仅超级管理员可执行订单审核操作';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception '未找到指定订单';
  end if;

  if p_action = 'approve' then
    v_next_status := coalesce(
      nullif(trim(coalesce(p_next_order_status, '')), '')::public.order_status,
      v_order.order_status
    );

    if v_order.order_status = 'cancelled' and v_next_status <> 'cancelled' then
      raise exception '已取消订单不可恢复为正常状态';
    end if;

    update public.orders
    set
      admin_audit_status = 'approved',
      admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid(),
      order_status = v_next_status,
      payment_status = case
        when v_next_status in ('paid', 'processing', 'shipped', 'delivered') and payment_status = 'unpaid'
          then 'paid'
        else payment_status
      end
    where id = p_order_id;

    return jsonb_build_object('success', true, 'action', 'approve');

  elsif p_action = 'flag' then
    update public.orders
    set
      admin_audit_status = 'flagged',
      admin_audit_note = case when v_note <> '' then v_note else '管理员标记风控待查' end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;

    return jsonb_build_object('success', true, 'action', 'flag');

  elsif p_action = 'reject_cancel' then
    if v_order.order_status <> 'cancelled' then
      for v_item in
        select product_id, quantity from public.order_items where order_id = p_order_id
      loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            sold_count = greatest(0, sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
    end if;

    update public.orders
    set
      order_status = 'cancelled',
      payment_status = case
        when v_order.payment_status = 'paid' then 'refund_pending'
        when v_order.payment_status = 'refunded' then 'refunded'
        else 'cancelled'
      end,
      admin_audit_status = 'rejected',
      admin_audit_note = case when v_note <> '' then v_note else '管理员审核驳回并取消订单' end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;

    return jsonb_build_object('success', true, 'action', 'reject_cancel');

  elsif p_action = 'mark_refunded' then
    update public.orders
    set
      payment_status = 'refunded',
      order_status = 'cancelled',
      admin_audit_status = case
        when v_order.admin_audit_status = 'pending_review' then 'approved'
        else v_order.admin_audit_status
      end,
      admin_audit_note = case when v_note <> '' then v_note else '管理员已确认退款完成' end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;

    return jsonb_build_object('success', true, 'action', 'mark_refunded');

  elsif p_action = 'update_status_logistics' then
    v_next_status := coalesce(
      nullif(trim(coalesce(p_next_order_status, '')), '')::public.order_status,
      v_order.order_status
    );

    if v_order.order_status = 'cancelled' and v_next_status <> 'cancelled' then
      raise exception '已取消订单库存已回退，不可直接恢复为非取消状态';
    end if;

    if v_order.order_status <> 'cancelled' and v_next_status = 'cancelled' then
      for v_item in
        select product_id, quantity from public.order_items where order_id = p_order_id
      loop
        update public.products
        set stock_qty = stock_qty + v_item.quantity,
            sold_count = greatest(0, sold_count - v_item.quantity)
        where id = v_item.product_id;
      end loop;
    end if;

    update public.orders
    set
      order_status = v_next_status,
      payment_status = case
        when v_next_status = 'cancelled' and payment_status = 'paid' then 'refund_pending'
        when v_next_status = 'cancelled' and payment_status <> 'refunded' then 'cancelled'
        else payment_status
      end,
      courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
      tracking_number = coalesce(nullif(trim(coalesce(p_tracking_number, '')), ''), tracking_number),
      shipped_at = case
        when v_next_status = 'shipped' and shipped_at is null then now()
        else shipped_at
      end,
      delivered_at = case
        when v_next_status = 'delivered' and delivered_at is null then now()
        else delivered_at
      end,
      admin_audit_note = case when v_note <> '' then v_note else admin_audit_note end,
      admin_audited_at = now(),
      admin_audited_by = auth.uid()
    where id = p_order_id;

    return jsonb_build_object('success', true, 'action', 'update_status_logistics');
  else
    raise exception '不支持的操作类型: %', p_action;
  end if;
end;
$$;

revoke all on function public.admin_process_order(uuid, text, text, text, text, text) from public;
grant execute on function public.admin_process_order(uuid, text, text, text, text, text) to authenticated;

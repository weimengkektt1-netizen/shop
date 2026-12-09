-- ============================================================================
-- 大马优品 MYYouPin · 019: 自定义银行收款选项、二维码配置与买家支付凭证截图上传
-- ============================================================================

-- 1. 扩展 payment_gateway_configs：支持银行名称、银行户口号码、收款人姓名、收款二维码与自定义开关
alter table public.payment_gateway_configs
  add column if not exists bank_name text not null default '',
  add column if not exists account_number text not null default '',
  add column if not exists account_holder text not null default '',
  add column if not exists qr_code_url text not null default '',
  add column if not exists is_custom boolean not null default false;

-- 2. 更新 submit_payment_proof RPC：允许仅上传截图、仅填写备注或两者同时提交
create or replace function public.submit_payment_proof(
  p_payment_ref text,
  p_proof_note text default '',
  p_proof_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.payment_transactions%rowtype;
  v_note text := trim(coalesce(p_proof_note, ''));
  v_url text := nullif(trim(coalesce(p_proof_url, '')), '');
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select * into v_tx
  from public.payment_transactions
  where payment_ref = p_payment_ref and buyer_id = auth.uid()
  for update;

  if not found then
    raise exception '未找到该付款单';
  end if;
  if v_tx.status = 'paid' then
    raise exception '该笔订单已完成付款，请勿重复提交';
  end if;
  if v_note = '' and v_url is null then
    raise exception '请上传转账截图或填写转账参考号备注';
  end if;

  update public.payment_transactions
  set
    status = 'awaiting_verification',
    proof_note = case when v_note <> '' then v_note else '买家已上传转账截图凭证' end,
    proof_url = coalesce(v_url, v_tx.proof_url)
  where id = v_tx.id;

  return jsonb_build_object(
    'success', true,
    'status', 'awaiting_verification',
    'proof_url', coalesce(v_url, v_tx.proof_url)
  );
end;
$$;

revoke all on function public.submit_payment_proof(text, text, text) from public;
grant execute on function public.submit_payment_proof(text, text, text) to authenticated;

-- 3. 创建支付凭证与收款二维码专用存储桶 (payment-proofs) 与严格按用户隔离的上传策略
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', true)
on conflict (id) do nothing;

drop policy if exists "payment_proofs_public_read" on storage.objects;
create policy "payment_proofs_public_read"
on storage.objects for select
using (bucket_id = 'payment-proofs');

drop policy if exists "payment_proofs_authenticated_upload" on storage.objects;
create policy "payment_proofs_authenticated_upload"
on storage.objects for insert
with check (
  bucket_id = 'payment-proofs'
  and auth.role() = 'authenticated'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.get_my_role() = 'super_admin'
  )
);

drop policy if exists "payment_proofs_owner_or_admin_update" on storage.objects;
create policy "payment_proofs_owner_or_admin_update"
on storage.objects for update
using (
  bucket_id = 'payment-proofs'
  and (
    public.get_my_role() = 'super_admin'
    or (storage.foldername(name))[1] = auth.uid()::text
  )
)
with check (
  bucket_id = 'payment-proofs'
  and (
    public.get_my_role() = 'super_admin'
    or (storage.foldername(name))[1] = auth.uid()::text
  )
);

drop policy if exists "payment_proofs_owner_or_admin_delete" on storage.objects;
create policy "payment_proofs_owner_or_admin_delete"
on storage.objects for delete
using (
  bucket_id = 'payment-proofs'
  and (
    public.get_my_role() = 'super_admin'
    or (storage.foldername(name))[1] = auth.uid()::text
  )
);

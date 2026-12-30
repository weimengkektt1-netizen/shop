-- ============================================================================
-- 大马优品 MYYouPin · 045:
--   PWA 手机锁屏推送通知 (Web Push) + 买家客服/商品问答通知触发器 + Realtime 实时提醒
--   1. 创建 push_subscriptions 表与原子订阅/退订 RPC（支持同设备切换账号无缝覆盖）
--   2. 创建仅服务端/触发器可读的 private_push_config 表存储 Webhook 回调配置
--   3. 新增 support_messages 与 product_questions 触发器：买家询问商店客服/商品问答时自动通知商家
--   4. 新增 notifications AFTER INSERT 触发器：通过 pg_net 异步调用 send-web-push Edge Function
--   5. 将 public.notifications 加入 supabase_realtime 发布，保障后台实时弹窗与提示音
-- ============================================================================

create extension if not exists pg_net with schema extensions;

-- 1. 设备推送订阅表 (push_subscriptions)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  device_label text not null default '',
  is_active boolean not null default true,
  last_success_at timestamptz,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_active
  on public.push_subscriptions(user_id, is_active);

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
  on public.push_subscriptions for select
  using (user_id = (select auth.uid()));

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions for delete
  using (user_id = (select auth.uid()));

-- 原子写入/更新当前登录用户的设备推送订阅（同手机换号登录时自动归属到新账号）
create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default '',
  p_device_label text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := trim(coalesce(p_endpoint, ''));
  v_p256dh text := trim(coalesce(p_p256dh, ''));
  v_auth text := trim(coalesce(p_auth, ''));
  v_row public.push_subscriptions%rowtype;
begin
  if v_uid is null then
    raise exception '请先登录后再开启推送通知';
  end if;
  if v_endpoint = '' or v_p256dh = '' or v_auth = '' then
    raise exception '浏览器推送订阅参数不完整';
  end if;
  if left(v_endpoint, 8) <> 'https://' then
    raise exception '推送端点必须为 HTTPS 链接';
  end if;

  insert into public.push_subscriptions (
    user_id, endpoint, p256dh, auth, user_agent, device_label, is_active, last_error
  )
  values (
    v_uid,
    v_endpoint,
    v_p256dh,
    v_auth,
    left(coalesce(p_user_agent, ''), 300),
    left(coalesce(p_device_label, ''), 120),
    true,
    ''
  )
  on conflict (endpoint) do update set
    user_id = v_uid,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    device_label = excluded.device_label,
    is_active = true,
    last_error = '',
    updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'success', true,
    'id', v_row.id,
    'endpoint', v_row.endpoint
  );
end;
$$;

revoke all on function public.upsert_push_subscription(text, text, text, text, text) from public;
grant execute on function public.upsert_push_subscription(text, text, text, text, text) to authenticated;

create or replace function public.remove_push_subscription(p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer := 0;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  delete from public.push_subscriptions
  where user_id = v_uid
    and endpoint = trim(coalesce(p_endpoint, ''));

  get diagnostics v_deleted = row_count;
  return jsonb_build_object('success', true, 'deleted', v_deleted);
end;
$$;

revoke all on function public.remove_push_subscription(text) from public;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- 2. 服务端推送回调配置表（开启 RLS 且不开放任何前端策略，仅 SECURITY DEFINER / service_role 可读）
create table if not exists public.private_push_config (
  id integer primary key default 1 check (id = 1),
  edge_function_url text not null default '',
  webhook_secret text not null default '',
  vapid_public_key text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.private_push_config enable row level security;

insert into public.private_push_config (id)
values (1)
on conflict (id) do nothing;

create or replace function public.get_web_push_public_key()
returns text
language sql
security definer
set search_path = public
as $$
  select coalesce(vapid_public_key, '')
  from public.private_push_config
  where id = 1;
$$;

revoke all on function public.get_web_push_public_key() from public;
grant execute on function public.get_web_push_public_key() to authenticated;

-- 3. 客服消息触发器：买家询问商店客服时实时写入商家 notifications（同时覆盖买家/代理/超管通知）
create or replace function public.notify_on_support_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conv public.support_conversations%rowtype;
  v_merch_owner uuid;
  v_agent_admin uuid;
  v_admin_rec record;
  v_sender_name text := '';
  v_preview text := '';
  v_raw_body text := trim(coalesce(new.body, ''));
begin
  select * into v_conv
  from public.support_conversations
  where id = new.conversation_id;

  if not found then
    return new;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, '用户')
    into v_sender_name
  from public.profiles
  where id = new.sender_id;

  if position('[[PRODUCT_CARD:' in v_raw_body) > 0 then
    v_preview := coalesce(v_sender_name, '买家') || ' 发来商品咨询卡片，请点击查看并回复';
  else
    v_preview := coalesce(v_sender_name, '用户') || '：' || left(v_raw_body, 90);
  end if;

  if v_conv.conversation_type = 'buyer_merchant' then
    select owner_id into v_merch_owner
    from public.merchants
    where id = v_conv.merchant_id;

    if new.sender_role = 'buyer' then
      if v_merch_owner is not null and v_merch_owner <> new.sender_id then
        perform public.create_notification(
          v_merch_owner,
          'support',
          '收到买家店铺咨询',
          v_preview,
          '/merchant/support?convId=' || new.conversation_id::text
        );
      end if;
    elsif new.sender_role in ('merchant', 'super_admin') then
      if v_conv.buyer_id is not null and v_conv.buyer_id <> new.sender_id then
        perform public.create_notification(
          v_conv.buyer_id,
          'support',
          '商家回复了您的咨询',
          v_preview,
          '/buyer/support?convId=' || new.conversation_id::text
        );
      end if;
    end if;

  elsif v_conv.conversation_type = 'buyer_admin' then
    if new.sender_role = 'buyer' then
      for v_admin_rec in
        select id from public.profiles
        where role = 'super_admin' and account_status = 'active'
        limit 10
      loop
        if v_admin_rec.id <> new.sender_id then
          perform public.create_notification(
            v_admin_rec.id,
            'support',
            '收到买家平台客服咨询',
            v_preview,
            '/admin/support?convId=' || new.conversation_id::text
          );
        end if;
      end loop;
    elsif new.sender_role = 'super_admin' then
      if v_conv.buyer_id is not null and v_conv.buyer_id <> new.sender_id then
        perform public.create_notification(
          v_conv.buyer_id,
          'support',
          '平台客服回复了您的消息',
          v_preview,
          '/buyer/support?convId=' || new.conversation_id::text
        );
      end if;
    end if;

  elsif v_conv.conversation_type = 'merchant_agent' then
    select owner_id into v_merch_owner from public.merchants where id = v_conv.merchant_id;
    select agent_admin_id into v_agent_admin from public.agent_teams where id = v_conv.agent_team_id;

    if new.sender_role = 'merchant' and v_agent_admin is not null and v_agent_admin <> new.sender_id then
      perform public.create_notification(
        v_agent_admin,
        'support',
        '旗下商家发来消息',
        v_preview,
        '/agent/support?convId=' || new.conversation_id::text
      );
    elsif new.sender_role in ('agent_admin', 'super_admin') and v_merch_owner is not null and v_merch_owner <> new.sender_id then
      perform public.create_notification(
        v_merch_owner,
        'support',
        '代理/平台发来新消息',
        v_preview,
        '/merchant/support?convId=' || new.conversation_id::text
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notify_support_message on public.support_messages;
create trigger trg_notify_support_message
  after insert on public.support_messages
  for each row execute function public.notify_on_support_message();

-- 4. 商品问答触发器：买家在商品页提问时通知对应商家
create or replace function public.notify_on_product_question()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merch_owner uuid;
  v_product_name text;
begin
  select owner_id into v_merch_owner from public.merchants where id = new.merchant_id;
  select name into v_product_name from public.products where id = new.product_id;

  if v_merch_owner is not null and v_merch_owner <> new.asker_id then
    perform public.create_notification(
      v_merch_owner,
      'support',
      '收到买家商品提问',
      coalesce(left(v_product_name, 36), '店铺商品') || '：' || left(trim(coalesce(new.question, '')), 70),
      '/merchant/reviews'
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notify_product_question on public.product_questions;
create trigger trg_notify_product_question
  after insert on public.product_questions
  for each row execute function public.notify_on_product_question();

-- 5. notifications AFTER INSERT -> 异步调用 send-web-push Edge Function 推送到手机锁屏
create or replace function public.dispatch_web_push_on_notification()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.private_push_config%rowtype;
  v_has_sub boolean := false;
begin
  select exists (
    select 1
    from public.push_subscriptions
    where user_id = new.recipient_id
      and is_active = true
  ) into v_has_sub;

  if not v_has_sub then
    return new;
  end if;

  select * into v_cfg from public.private_push_config where id = 1;
  if v_cfg.edge_function_url is null
     or trim(v_cfg.edge_function_url) = ''
     or v_cfg.webhook_secret is null
     or trim(v_cfg.webhook_secret) = '' then
    return new;
  end if;

  begin
    perform net.http_post(
      url := v_cfg.edge_function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-secret', v_cfg.webhook_secret
      ),
      body := jsonb_build_object(
        'notification_id', new.id,
        'recipient_id', new.recipient_id,
        'category', coalesce(new.category, 'system'),
        'title', coalesce(new.title, '大马优品新通知'),
        'body', coalesce(new.body, ''),
        'link_url', coalesce(new.link_url, '/')
      )
    );
  exception when others then
    -- 推送网络异常绝不阻断下单或客服发消息事务
    null;
  end;

  return new;
end;
$$;

drop trigger if exists trg_dispatch_web_push_on_notification on public.notifications;
create trigger trg_dispatch_web_push_on_notification
  after insert on public.notifications
  for each row execute function public.dispatch_web_push_on_notification();

-- 6. 开启 notifications 表的 Supabase Realtime（确保前端实时弹窗与叮咚提示音即时送达）
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
exception when others then
  null;
end $$;

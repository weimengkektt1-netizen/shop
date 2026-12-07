-- ============================================================================
-- 大马优品 MYYouPin · Phase 7: 站内实时客服系统 (support_conversations & support_messages)
-- ============================================================================

create table if not exists public.support_conversations (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null default '在线客服咨询',
  status text not null default 'open' check (status in ('open', 'resolved', 'closed')),
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_conversations_buyer
  on public.support_conversations(buyer_id, last_message_at desc);

create index if not exists idx_support_conversations_status
  on public.support_conversations(status, last_message_at desc);

drop trigger if exists trg_support_conversations_updated_at on public.support_conversations;
create trigger trg_support_conversations_updated_at
  before update on public.support_conversations
  for each row execute function public.set_updated_at();

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.support_conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_role public.user_role not null default 'buyer',
  body text not null check (length(trim(body)) > 0),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_messages_conv_created
  on public.support_messages(conversation_id, created_at asc);

-- 强制从数据库当前会话写入 sender_id 与 sender_role，防止前端伪造管理员消息，并同步会话摘要
create or replace function public.handle_new_support_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
begin
  if auth.uid() is not null then
    new.sender_id := auth.uid();
    select role into v_role from public.profiles where id = auth.uid();
    new.sender_role := coalesce(v_role, 'buyer');
  end if;

  update public.support_conversations
  set last_message_at = now(),
      last_message_preview = left(trim(new.body), 120),
      status = case
        when new.sender_role <> 'super_admin' and status = 'resolved' then 'open'
        else status
      end
  where id = new.conversation_id;

  return new;
end;
$$;

drop trigger if exists trg_handle_new_support_message on public.support_messages;
create trigger trg_handle_new_support_message
  before insert on public.support_messages
  for each row execute function public.handle_new_support_message();

-- 启用 RLS
alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;

-- support_conversations 策略
create policy "support_conversations_select_own_or_admin"
on public.support_conversations for select
using (
  buyer_id = auth.uid()
  or public.get_my_role() = 'super_admin'
);

create policy "support_conversations_insert_own"
on public.support_conversations for insert
with check (
  buyer_id = auth.uid()
);

create policy "support_conversations_update_own_or_admin"
on public.support_conversations for update
using (
  buyer_id = auth.uid()
  or public.get_my_role() = 'super_admin'
)
with check (
  buyer_id = auth.uid()
  or public.get_my_role() = 'super_admin'
);

-- support_messages 策略
create policy "support_messages_select_own_or_admin"
on public.support_messages for select
using (
  public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.support_conversations c
    where c.id = support_messages.conversation_id
      and c.buyer_id = auth.uid()
  )
);

create policy "support_messages_insert_own_or_admin"
on public.support_messages for insert
with check (
  public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.support_conversations c
    where c.id = support_messages.conversation_id
      and c.buyer_id = auth.uid()
      and c.status <> 'closed'
  )
);

create policy "support_messages_update_read_status"
on public.support_messages for update
using (
  public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.support_conversations c
    where c.id = support_messages.conversation_id
      and c.buyer_id = auth.uid()
  )
)
with check (
  public.get_my_role() = 'super_admin'
  or exists (
    select 1 from public.support_conversations c
    where c.id = support_messages.conversation_id
      and c.buyer_id = auth.uid()
  )
);

-- 开启 Supabase Realtime 实时消息推送
do $$
begin
  alter publication supabase_realtime add table public.support_conversations;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.support_messages;
exception when duplicate_object then null;
end $$;

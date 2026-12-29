import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Send,
  Plus,
  MessageCircle,
  ArrowLeft,
  Headphones,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase, isSupabaseConfigured } from '../../lib/supabase.js';
import {
  SUPPORT_STATUS_LABELS,
  SUPPORT_TOPICS,
  createSupportConversation,
  fetchConversationMessages,
  fetchMyConversations,
  markIncomingMessagesRead,
  sendSupportMessage,
} from '../../services/supportService.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import { formatChatPreview } from '../../lib/chatProductCard.js';
import ChatMessageBody from './ChatMessageBody.jsx';

export default function SupportChatPanel({ compact = false, onUnreadChange }) {
  const { user, isAuthenticated } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [showNewForm, setShowNewForm] = useState(false);
  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]);
  const [firstMsg, setFirstMsg] = useState('');
  const [replyText, setReplyText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const loadConversations = useCallback(async () => {
    if (!isSupabaseConfigured || !user?.id) return;
    setLoading(true);
    try {
      const list = await fetchMyConversations(user.id);
      setConversations(list);
      const totalUnread = list.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      onUnreadChange?.(totalUnread);
      if (list.length === 0) {
        setShowNewForm(true);
      }
    } catch (err) {
      setError(err.message || '加载客服记录失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id, onUnreadChange]);

  const loadMessages = useCallback(
    async (convId) => {
      if (!convId || !isSupabaseConfigured || !user?.id) return;
      try {
        const list = await fetchConversationMessages(convId);
        setMessages(list);
        await markIncomingMessagesRead(convId, false, user.id);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
        );
      } catch (err) {
        setError(err.message || '加载聊天消息失败');
      }
    },
    [user?.id]
  );

  useEffect(() => {
    if (isAuthenticated && user?.id) {
      loadConversations();
    }
  }, [isAuthenticated, user?.id, loadConversations]);

  useEffect(() => {
    if (selectedId) {
      loadMessages(selectedId);
    }
  }, [selectedId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Realtime subscription for live admin replies
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const channel = supabase
      .channel(`buyer-support-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'support_messages' },
        (payload) => {
          const convId = payload.new?.conversation_id;
          if (selectedId && convId === selectedId) {
            loadMessages(selectedId);
          }
          loadConversations();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, selectedId, loadMessages, loadConversations]);

  const handleCreateConversation = async (e) => {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      const conv = await createSupportConversation(user.id, topic, firstMsg);
      setFirstMsg('');
      setShowNewForm(false);
      await loadConversations();
      setSelectedId(conv.id);
    } catch (err) {
      setError(err.message || '发送咨询失败');
    } finally {
      setSending(false);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedId) return;
    setSending(true);
    setError('');
    try {
      await sendSupportMessage(selectedId, user.id, replyText);
      setReplyText('');
      await loadMessages(selectedId);
      await loadConversations();
    } catch (err) {
      setError(err.message || '发送消息失败');
    } finally {
      setSending(false);
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="p-6 text-center text-xs text-slate-600 space-y-2">
        <Headphones className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="font-semibold text-slate-800">尚未连接 Supabase 后端</p>
        <p>站内实时客服需要连接 Supabase 数据库并执行 006_support_chat.sql 后使用。</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-900">请先登录后联系在线客服</h3>
          <p className="text-xs text-slate-500">
            登录后可发起一对一咨询、实时接收平台管理员回复，并保留历史对话记录。
          </p>
        </div>
        <div className="flex justify-center gap-2">
          <Link
            to="/login"
            className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
          >
            前往登录
          </Link>
          <Link
            to="/register"
            className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
          >
            买家注册
          </Link>
        </div>
      </div>
    );
  }

  const activeConv = conversations.find((c) => c.id === selectedId);

  return (
    <div className={`flex flex-col ${compact ? 'h-[440px]' : 'h-[600px]'} bg-white`}>
      {error && (
        <div className="mx-4 mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {showNewForm ? (
        <form onSubmit={handleCreateConversation} className="p-4 space-y-3 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">发起新的客服咨询</h3>
            {conversations.length > 0 && (
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                返回历史对话
              </button>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">咨询类型</label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:border-brand-500"
            >
              {SUPPORT_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              请描述您的问题 *
            </label>
            <textarea
              rows={compact ? 5 : 7}
              required
              value={firstMsg}
              onChange={(e) => setFirstMsg(e.target.value)}
              placeholder="例如：请问订单 MY-20261207-XXXXXX 什么时候发货？"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
            />
          </div>
          <button
            type="submit"
            disabled={sending}
            className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            {sending ? '发送中...' : '提交并开启客服对话'}
          </button>
        </form>
      ) : selectedId && activeConv ? (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> 会话列表
            </button>
            <div className="text-xs font-bold text-slate-800 truncate max-w-[180px]">
              {activeConv.subject}
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-medium">
              {SUPPORT_STATUS_LABELS[activeConv.status] || activeConv.status}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
            {messages.map((m) => {
              const isMine = m.sender_id === user?.id;
              const senderLabel = isMine
                ? '我'
                : m.sender_role === 'super_admin'
                  ? '平台官方客服'
                  : m.sender_role === 'merchant'
                    ? '入驻店铺客服'
                    : m.sender_role === 'agent_admin'
                      ? '代理负责人'
                      : '对方';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="text-[10px] text-slate-400 mb-1 px-1">
                    {senderLabel} · {formatDateTimeMY(m.created_at)}
                  </div>
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed space-y-1.5 whitespace-pre-wrap ${
                      isMine
                        ? 'bg-brand-500 text-white rounded-tr-sm'
                        : 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm'
                    }`}
                  >
                    <ChatMessageBody body={m.body} darkBubble={isMine} />
                    {m.attachment_url && (
                      <a href={m.attachment_url} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={m.attachment_url}
                          alt="附件图片"
                          className="max-w-[180px] rounded-lg border border-black/10"
                        />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {activeConv.status === 'closed' ? (
            <div className="p-3 border-t border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
              该对话已关闭，如需继续咨询请发起新对话。
            </div>
          ) : (
            <form
              onSubmit={handleSendReply}
              className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="输入讯息回复客服..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-slate-100 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <button
                type="submit"
                disabled={sending || !replyText.trim()}
                className="p-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white transition disabled:opacity-50"
                aria-label="发送消息"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">我的客服对话</span>
            <button
              type="button"
              onClick={() => setShowNewForm(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-500 text-white text-[11px] font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> 新建咨询
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">加载中...</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <MessageCircle className="w-8 h-8 text-slate-300 mx-auto" />
                <p>暂无历史咨询记录</p>
              </div>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className="w-full text-left p-4 hover:bg-slate-50 transition flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {conv.subject}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-brand-500 text-white text-[10px] font-bold">
                          {conv.unreadCount} 条新回复
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {formatChatPreview(conv.last_message_preview) || '点击查看对话详情'}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {formatDateTimeMY(conv.last_message_at)}
                    </p>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                    {SUPPORT_STATUS_LABELS[conv.status] || conv.status}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

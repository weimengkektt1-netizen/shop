import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Plus, MessageCircle, ImagePlus, Store } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import {
  CONVERSATION_TYPE_LABELS,
  SUPPORT_STATUS_LABELS,
  createSupportConversation,
  fetchConversationMessages,
  fetchMyConversations,
  markIncomingMessagesRead,
  sendSupportMessage,
  uploadSupportAttachment,
} from '../../services/supportService.js';

export default function MultiPartyChatPanel({ roleMode = 'buyer' }) {
  const { user, merchantInfo, agentTeamInfo } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [stores, setStores] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [showNew, setShowNew] = useState(false);

  const [newType, setNewType] = useState(
    roleMode === 'buyer'
      ? 'buyer_merchant'
      : roleMode === 'merchant'
        ? 'merchant_agent'
        : 'agent_admin'
  );
  const [selectedMerchantId, setSelectedMerchantId] = useState('');
  const [subject, setSubject] = useState('');
  const [firstBody, setFirstBody] = useState('');
  const [replyText, setReplyText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const list = await fetchMyConversations(user.id, roleMode, {
        merchantId: merchantInfo?.id,
        agentTeamId: agentTeamInfo?.id,
      });
      setConversations(list);
      setSelectedId((prev) => prev || list[0]?.id || null);
      if (roleMode === 'buyer' && supabase) {
        const { data: sList } = await supabase
          .from('merchants')
          .select('id, store_name, slug')
          .eq('status', 'active')
          .order('store_name');
        setStores(sList || []);
        if (sList?.[0]?.id && !selectedMerchantId) {
          setSelectedMerchantId(sList[0].id);
        }
      }
    } catch (err) {
      setError(err.message || '加载对话列表失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id, roleMode, merchantInfo?.id, agentTeamInfo?.id, selectedMerchantId]);

  const loadMessages = useCallback(
    async (convId) => {
      if (!convId || !user?.id) return;
      try {
        const list = await fetchConversationMessages(convId);
        setMessages(list);
        await markIncomingMessagesRead(convId, false, user.id);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
        );
      } catch (err) {
        setError(err.message || '加载消息记录失败');
      }
    },
    [user?.id]
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (selectedId) loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!firstBody.trim()) return;
    setError('');
    setSending(true);
    try {
      const opts =
        roleMode === 'buyer'
          ? {
              conversationType: newType,
              merchantId: newType === 'buyer_merchant' ? selectedMerchantId : null,
            }
          : roleMode === 'merchant'
            ? {
                conversationType: 'merchant_agent',
                merchantId: merchantInfo?.id || null,
                agentTeamId: merchantInfo?.agent_team_id || null,
              }
            : {
                conversationType: 'agent_admin',
                agentTeamId: agentTeamInfo?.id || null,
              };

      const conv = await createSupportConversation(
        user.id,
        subject.trim() || CONVERSATION_TYPE_LABELS[opts.conversationType],
        firstBody.trim(),
        opts
      );
      setFirstBody('');
      setSubject('');
      setShowNew(false);
      await loadConversations();
      setSelectedId(conv.id);
    } catch (err) {
      setError(err.message || '创建会话失败');
    } finally {
      setSending(false);
    }
  };

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingImg(true);
    setError('');
    try {
      const url = await uploadSupportAttachment(user.id, file);
      setAttachmentUrl(url);
    } catch (err) {
      setError(err.message || '图片上传失败');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedId || (!replyText.trim() && !attachmentUrl)) return;
    setSending(true);
    setError('');
    try {
      await sendSupportMessage(selectedId, user.id, replyText, attachmentUrl || null);
      setReplyText('');
      setAttachmentUrl('');
      await loadMessages(selectedId);
      await loadConversations();
    } catch (err) {
      setError(err.message || '发送失败');
    } finally {
      setSending(false);
    }
  };

  const activeConv = conversations.find((c) => c.id === selectedId);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
      {error && (
        <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[520px]">
        <div className="md:col-span-4 border-r border-slate-200 flex flex-col">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              会话列表 ({conversations.length})
            </span>
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> 发起沟通
            </button>
          </div>

          <div className="divide-y divide-slate-100 overflow-y-auto flex-1 max-h-[520px]">
            {loading ? (
              <div className="p-4 text-xs text-slate-400">加载中...</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                暂无会话，点击右上角「发起沟通」
              </div>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setShowNew(false);
                    setSelectedId(c.id);
                  }}
                  className={`w-full text-left p-3.5 transition ${
                    selectedId === c.id && !showNew
                      ? 'bg-brand-50/70 border-l-2 border-brand-500'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                      {CONVERSATION_TYPE_LABELS[c.conversation_type] || c.conversation_type}
                    </span>
                    {c.unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-brand-500 text-white text-[10px] font-bold">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-1 truncate">
                    {c.merchants?.store_name ? `${c.merchants.store_name} · ` : ''}
                    {c.subject}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {c.last_message_preview || '暂无消息'}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="md:col-span-8 flex flex-col">
          {showNew ? (
            <form onSubmit={handleCreate} className="p-5 space-y-4 text-xs">
              <div className="font-bold text-slate-900 text-sm">发起新站内沟通</div>
              {roleMode === 'buyer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">沟通对象</label>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="buyer_merchant">联系入驻店铺客服</option>
                      <option value="buyer_admin">联系平台官方客服</option>
                    </select>
                  </div>
                  {newType === 'buyer_merchant' && (
                    <div>
                      <label className="block text-slate-600 font-semibold mb-1">选择店铺</label>
                      <select
                        value={selectedMerchantId}
                        onChange={(e) => setSelectedMerchantId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      >
                        {stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.store_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-slate-600 font-semibold mb-1">主题</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="例如：商品尺寸咨询 / 发货催单 / 团队运营协助"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">沟通内容</label>
                <textarea
                  rows={4}
                  required
                  value={firstBody}
                  onChange={(e) => setFirstBody(e.target.value)}
                  placeholder="请详细描述您的问题..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
                >
                  {sending ? '发送中...' : '发送并创建会话'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNew(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600"
                >
                  取消
                </button>
              </div>
            </form>
          ) : !activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-slate-400 text-xs gap-2">
              <MessageCircle className="w-8 h-8 text-slate-300" />
              <span>选择左侧会话或发起新的沟通</span>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs bg-slate-50/70">
                <div>
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    {activeConv.merchants?.store_name && (
                      <span className="inline-flex items-center gap-1 text-brand-600">
                        <Store className="w-3.5 h-3.5" /> {activeConv.merchants.store_name} ·
                      </span>
                    )}
                    {activeConv.subject}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {CONVERSATION_TYPE_LABELS[activeConv.conversation_type] || activeConv.conversation_type} ·{' '}
                    {SUPPORT_STATUS_LABELS[activeConv.status] || activeConv.status}
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[380px]">
                {messages.map((m) => {
                  const mine = m.sender_id === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-xs space-y-1.5 ${
                          mine
                            ? 'bg-slate-900 text-white rounded-br-sm'
                            : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{m.body}</div>
                        {m.attachment_url && (
                          <a href={m.attachment_url} target="_blank" rel="noreferrer">
                            <img
                              src={m.attachment_url}
                              alt="聊天附件"
                              className="max-w-[200px] rounded-lg border border-white/20"
                            />
                          </a>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1">
                        {m.sender_role} · {formatDateTimeMY(m.created_at)}
                      </span>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSendReply}
                className="p-3 border-t border-slate-100 space-y-2 bg-slate-50/40"
              >
                {attachmentUrl && (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <img src={attachmentUrl} alt="" className="w-10 h-10 rounded object-cover" />
                    <button
                      type="button"
                      onClick={() => setAttachmentUrl('')}
                      className="text-rose-600 underline"
                    >
                      移除图片
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <label className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-slate-600">
                    <ImagePlus className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadImage}
                      disabled={uploadingImg}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={uploadingImg ? '图片上传中...' : '输入回复内容...'}
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="submit"
                    disabled={sending || uploadingImg}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5" /> 发送
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

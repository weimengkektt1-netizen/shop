import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Search,
  Headphones,
  CheckCircle2,
  RotateCcw,
  XCircle,
  Mail,
  Phone,
  ImagePlus,
  Store,
  Handshake,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import {
  CONVERSATION_TYPE_LABELS,
  SUPPORT_STATUS_LABELS,
  createChatPriceOffer,
  fetchAllSupportConversationsAdmin,
  fetchConversationMessages,
  fetchConversationPriceOffers,
  markIncomingMessagesRead,
  respondChatPriceOffer,
  sendSupportMessage,
  updateConversationStatus,
  uploadSupportAttachment,
} from '../../services/supportService.js';
import { ROLE_LABELS } from '../../lib/constants.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import {
  buildProductInquiryMessage,
  formatChatPreview,
} from '../../lib/chatProductCard.js';
import ChatMessageBody from '../../components/support/ChatMessageBody.jsx';
import StoreCatalogOfferModal from '../../components/support/StoreCatalogOfferModal.jsx';

const STATUS_STYLE = {
  open: 'bg-amber-50 text-amber-700 border-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-slate-100 text-slate-500 border-slate-200',
};

export default function AdminSupportPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replyAsMerchant, setReplyAsMerchant] = useState(true);
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [offersById, setOffersById] = useState({});
  const [busyOfferId, setBusyOfferId] = useState(null);
  const [offerModalState, setOfferModalState] = useState({
    open: false,
    mode: 'catalog',
    productId: '',
    variantId: '',
    quantity: '',
    price: '',
  });
  const bottomRef = useRef(null);
  const selectedIdRef = useRef(selectedId);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadConversations = useCallback(async () => {
    try {
      const list = await fetchAllSupportConversationsAdmin();
      setConversations(list);
      setSelectedId((prev) => prev || list[0]?.id || null);
    } catch (err) {
      setError(err.message || '加载客服会话列表失败');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (convId) => {
    if (!convId) return;
    try {
      const [list, offers] = await Promise.all([
        fetchConversationMessages(convId),
        fetchConversationPriceOffers(convId).catch(() => []),
      ]);
      setMessages(list);
      const map = {};
      (offers || []).forEach((o) => {
        map[o.id] = o;
      });
      setOffersById(map);
      await markIncomingMessagesRead(convId, true);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      setError(err.message || '加载对话消息失败');
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (selectedId) {
      loadMessages(selectedId);
    }
  }, [selectedId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel('admin-support-inbox')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'support_messages' },
        (payload) => {
          const convId = payload.new?.conversation_id;
          if (selectedIdRef.current && convId === selectedIdRef.current) {
            loadMessages(selectedIdRef.current);
          }
          loadConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_conversations' },
        () => {
          loadConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_price_offers' },
        (payload) => {
          const convId = payload.new?.conversation_id || payload.old?.conversation_id;
          if (selectedIdRef.current && convId === selectedIdRef.current) {
            loadMessages(selectedIdRef.current);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadMessages, loadConversations]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (channelFilter !== 'all' && (c.conversation_type || 'buyer_admin') !== channelFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const name = c.profiles?.full_name?.toLowerCase() || '';
        const email = c.profiles?.email?.toLowerCase() || '';
        const subject = c.subject?.toLowerCase() || '';
        const store = c.merchants?.store_name?.toLowerCase() || '';
        const team = c.agent_teams?.name?.toLowerCase() || '';
        return (
          name.includes(q) ||
          email.includes(q) ||
          subject.includes(q) ||
          store.includes(q) ||
          team.includes(q)
        );
      }
      return true;
    });
  }, [conversations, statusFilter, channelFilter, search]);

  const activeConv = conversations.find((c) => c.id === selectedId);
  const canNegotiateAsMerchant = Boolean(
    activeConv &&
      activeConv.conversation_type === 'buyer_merchant' &&
      activeConv.merchant_id &&
      activeConv.status !== 'closed'
  );

  const handleSendStoreProductInquiry = async (productPayload, customIntro) => {
    if (!selectedId || !user?.id) return;
    const body = buildProductInquiryMessage(
      productPayload,
      customIntro || '您好，欢迎了解这款商品，批量采购可协商专属优惠价。'
    );
    await sendSupportMessage(
      selectedId,
      user.id,
      body,
      null,
      replyAsMerchant ? { senderRole: 'merchant' } : {}
    );
    await loadMessages(selectedId);
    await loadConversations();
  };

  const handleCreateOffer = async ({
    productId,
    variantId,
    quantity,
    offeredUnitPriceMYR,
    note,
  }) => {
    if (!selectedId) return;
    await createChatPriceOffer({
      conversationId: selectedId,
      productId,
      variantId,
      quantity,
      offeredUnitPriceMYR,
      note,
      asMerchant: replyAsMerchant,
    });
    await loadMessages(selectedId);
    await loadConversations();
  };

  const handleRespondOffer = async (offerPayload, action) => {
    const escrowAmt = Number(offerPayload.escrow_amount_myr || 0);
    const confirmMap = {
      accept: `确认代商家同意接单（${offerPayload.quantity}件 × RM ${Number(offerPayload.offered_unit_price_myr).toFixed(2)}）？系统将校验商家店铺库存并扣减库存生成托管订单，买家确认收货后放款。`,
      reject:
        escrowAmt > 0
          ? `确认代商家拒绝该开价？平台将立即把买家冻结的 RM ${escrowAmt.toFixed(2)} 全额退回至买家钱包。`
          : '确认代商家拒绝该开价？',
      cancel: '确认撤回该笔报价？',
    };
    if (!window.confirm(confirmMap[action] || '确认执行操作？')) return;
    setBusyOfferId(offerPayload.id);
    setError('');
    try {
      await respondChatPriceOffer({
        offerId: offerPayload.id,
        action,
        asMerchant: replyAsMerchant,
      });
      await loadMessages(selectedId);
      await loadConversations();
    } catch (err) {
      setError(err.message || '处理开价失败');
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleCounterOffer = (offerPayload) => {
    setOfferModalState({
      open: true,
      mode: 'offer',
      productId: offerPayload.product_id || '',
      variantId: offerPayload.variant_id || '',
      quantity: offerPayload.quantity || 10,
      price: offerPayload.offered_unit_price_myr || '',
    });
  };

  const handleOfferFromProductCard = (card) => {
    setOfferModalState({
      open: true,
      mode: 'offer',
      productId: card.id || '',
      variantId: '',
      quantity: 10,
      price: card.price_myr ? (Math.round(Number(card.price_myr) * 0.9 * 100) / 100).toFixed(2) : '',
    });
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
    if ((!replyText.trim() && !attachmentUrl) || !selectedId || !user?.id) return;
    setSending(true);
    setError('');
    try {
      const sendAsMerchant =
        activeConv?.conversation_type === 'buyer_merchant' && replyAsMerchant;
      await sendSupportMessage(
        selectedId,
        user.id,
        replyText,
        attachmentUrl || null,
        sendAsMerchant ? { senderRole: 'merchant' } : {}
      );
      setReplyText('');
      setAttachmentUrl('');
      await loadMessages(selectedId);
      await loadConversations();
    } catch (err) {
      setError(err.message || '发送回复失败');
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    if (!selectedId) return;
    setError('');
    try {
      await updateConversationStatus(selectedId, nextStatus);
      await loadConversations();
    } catch (err) {
      setError(err.message || '更新会话状态失败');
    }
  };

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            在线客服回复中心
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-brand-500 text-white text-xs font-bold">
                {totalUnread} 条未读
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500">
            实时查看客户咨询并直接回复，支持状态流转与未读消息提醒
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
        {/* Left Conversation List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索客户姓名、邮箱或主题..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700"
            >
              <option value="all">全部沟通信道</option>
              <option value="buyer_admin">平台官方客服 (买家 ↔ 总部)</option>
              <option value="agent_admin">代理沟通 (代理 ↔ 总部)</option>
              <option value="buyer_merchant">店铺监管 (买家 ↔ 商家)</option>
              <option value="merchant_agent">团队监管 (商家 ↔ 代理)</option>
            </select>
            <div className="flex gap-1.5 text-[11px]">
              {[
                { id: 'all', label: '全部' },
                { id: 'open', label: '处理中' },
                { id: 'resolved', label: '已解决' },
                { id: 'closed', label: '已关闭' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`flex-1 py-1.5 rounded-lg font-semibold transition ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[520px]">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">加载客户咨询中...</div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <Headphones className="w-8 h-8 text-slate-300 mx-auto" />
                <p>暂无符合条件的客服对话</p>
              </div>
            ) : (
              filteredConversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`w-full text-left p-4 transition flex items-start justify-between gap-2 ${
                    selectedId === conv.id ? 'bg-brand-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                        {CONVERSATION_TYPE_LABELS[conv.conversation_type || 'buyer_admin'] ||
                          conv.conversation_type}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-brand-500 text-white text-[10px] font-bold">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {conv.profiles?.full_name || conv.profiles?.email || '买家用户'}
                      {conv.merchants?.store_name ? ` · ${conv.merchants.store_name}` : ''}
                      {conv.agent_teams?.name ? ` · ${conv.agent_teams.name}` : ''}
                    </div>
                    <div className="text-[11px] font-medium text-slate-700 truncate">
                      {conv.subject}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {formatChatPreview(conv.last_message_preview)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {formatDateTimeMY(conv.last_message_at)}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
                      STATUS_STYLE[conv.status] || STATUS_STYLE.open
                    }`}
                  >
                    {SUPPORT_STATUS_LABELS[conv.status] || conv.status}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Chat Thread */}
        <div className="lg:col-span-8 flex flex-col min-h-[500px]">
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400 space-y-2">
              <Headphones className="w-10 h-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">
                请从左侧选择一条客户咨询开始回复
              </p>
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {activeConv.profiles?.full_name || '客户'}
                    </h3>
                    <span className="text-xs text-slate-500">· {activeConv.subject}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3" /> {activeConv.profiles?.email}
                    </span>
                    {activeConv.profiles?.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {activeConv.profiles.phone}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeConv.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('resolved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> 标记已解决
                    </button>
                  )}
                  {activeConv.status !== 'open' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('open')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 重新开启
                    </button>
                  )}
                  {activeConv.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('closed')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition"
                    >
                      <XCircle className="w-3.5 h-3.5" /> 关闭会话
                    </button>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40 max-h-[420px]">
                {messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  const isAdmin = m.sender_role === 'super_admin' || isMine;
                  const senderLabel =
                    isMine && m.sender_role === 'merchant'
                      ? `我（代商家 ${activeConv.merchants?.store_name || ''} 回复）`
                      : m.sender_role === 'super_admin'
                        ? '我（官方客服）'
                        : ROLE_LABELS[m.sender_role] || activeConv.profiles?.full_name || '用户';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                    >
                      <div className="text-[10px] text-slate-400 mb-1 px-1">
                        {senderLabel} · {formatDateTimeMY(m.created_at)}
                      </div>
                      <div
                        className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-xs leading-relaxed space-y-1.5 whitespace-pre-wrap ${
                          isAdmin
                            ? 'bg-slate-900 text-white rounded-tr-sm'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm'
                        }`}
                      >
                        <ChatMessageBody
                          body={m.body}
                          darkBubble={isAdmin}
                          offersById={offersById}
                          viewerSide={canNegotiateAsMerchant ? 'merchant' : null}
                          onRespondOffer={canNegotiateAsMerchant ? handleRespondOffer : null}
                          onCounterOffer={canNegotiateAsMerchant ? handleCounterOffer : null}
                          onOfferProductCard={canNegotiateAsMerchant ? handleOfferFromProductCard : null}
                          busyOfferId={busyOfferId}
                        />
                        {m.attachment_url && (
                          <a href={m.attachment_url} target="_blank" rel="noreferrer" className="block">
                            <img
                              src={m.attachment_url}
                              alt="附件图片"
                              className="max-w-[220px] rounded-lg border border-black/10"
                            />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {/* Reply Input */}
              <form
                onSubmit={handleSendReply}
                className="p-4 border-t border-slate-200 bg-white space-y-2"
              >
                {activeConv.conversation_type === 'buyer_merchant' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-brand-700 bg-brand-50 border border-brand-200 px-3 py-1.5 rounded-xl cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={replyAsMerchant}
                        onChange={(e) => setReplyAsMerchant(e.target.checked)}
                        className="rounded text-brand-600"
                      />
                      <span className="font-semibold">
                        以商家「{activeConv.merchants?.store_name || '当前店铺'}」身份代回复买家问答
                      </span>
                    </label>
                    {canNegotiateAsMerchant && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setOfferModalState({
                              open: true,
                              mode: 'catalog',
                              productId: '',
                              variantId: '',
                              quantity: '',
                              price: '',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
                        >
                          <Store className="w-3.5 h-3.5 text-brand-500" /> 店铺商品
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setOfferModalState({
                              open: true,
                              mode: 'offer',
                              productId: '',
                              variantId: '',
                              quantity: '10',
                              price: '',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 text-[11px] font-semibold"
                        >
                          <Handshake className="w-3.5 h-3.5" /> 代商家报价
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {attachmentUrl && (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <img src={attachmentUrl} alt="" className="w-10 h-10 rounded object-cover border" />
                    <button
                      type="button"
                      onClick={() => setAttachmentUrl('')}
                      className="text-rose-600 underline"
                    >
                      移除图片
                    </button>
                  </div>
                )}
                <div className="flex items-end gap-3">
                  <label className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-600">
                    <ImagePlus className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImg}
                      onChange={handleUploadImage}
                      className="hidden"
                    />
                  </label>
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendReply(e);
                      }
                    }}
                    placeholder={
                      uploadingImg
                        ? '图片上传中...'
                        : '输入客服回复内容（按 Enter 发送，Shift + Enter 换行）...'
                    }
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || uploadingImg || (!replyText.trim() && !attachmentUrl)}
                    className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    {sending ? '发送中' : '发送回复'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      <StoreCatalogOfferModal
        open={offerModalState.open}
        onClose={() => setOfferModalState((prev) => ({ ...prev, open: false }))}
        merchantId={activeConv?.merchant_id || ''}
        storeName={activeConv?.merchants?.store_name || '当前店铺'}
        viewerSide="merchant"
        initialMode={offerModalState.mode}
        initialProductId={offerModalState.productId}
        initialVariantId={offerModalState.variantId}
        initialQuantity={offerModalState.quantity}
        initialPrice={offerModalState.price}
        onSendProductInquiry={handleSendStoreProductInquiry}
        onSubmitOffer={handleCreateOffer}
      />
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Send,
  Plus,
  MessageCircle,
  ImagePlus,
  Store,
  RefreshCw,
  CheckCircle2,
  Handshake,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import { ROLE_LABELS } from '../../lib/constants.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import {
  buildProductInquiryMessage,
  formatChatPreview,
} from '../../lib/chatProductCard.js';
import ChatMessageBody from './ChatMessageBody.jsx';
import StoreCatalogOfferModal from './StoreCatalogOfferModal.jsx';
import {
  CONVERSATION_TYPE_LABELS,
  SUPPORT_STATUS_LABELS,
  buyerPayAndFreezeOffer,
  createChatPriceOffer,
  createSupportConversation,
  fetchConversationMessages,
  fetchConversationPriceOffers,
  fetchMyConversations,
  markIncomingMessagesRead,
  respondChatPriceOffer,
  sendSupportMessage,
  updateConversationStatus,
  uploadSupportAttachment,
} from '../../services/supportService.js';

export default function MultiPartyChatPanel({ roleMode = 'buyer' }) {
  const { user, merchantInfo, agentTeamInfo } = useAuth();
  const [searchParams] = useSearchParams();
  const preselectMerchantId = searchParams.get('merchantId') || '';
  const preselectConvId = searchParams.get('convId') || '';

  const [conversations, setConversations] = useState([]);
  const [stores, setStores] = useState([]);
  const [selectedId, setSelectedId] = useState(preselectConvId || null);
  const [messages, setMessages] = useState([]);
  const [showNew, setShowNew] = useState(Boolean(preselectMerchantId && !preselectConvId));

  const defaultNewType =
    roleMode === 'buyer'
      ? 'buyer_merchant'
      : roleMode === 'merchant'
        ? merchantInfo?.agent_team_id
          ? 'merchant_agent'
          : 'buyer_admin'
        : 'agent_admin';

  const [newType, setNewType] = useState(defaultNewType);
  const [selectedMerchantId, setSelectedMerchantId] = useState(preselectMerchantId);
  const [subject, setSubject] = useState('');
  const [firstBody, setFirstBody] = useState('');
  const [replyText, setReplyText] = useState('');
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
    payEscrowOffer: null,
  });
  const bottomRef = useRef(null);
  const replyInputRef = useRef(null);
  const selectedIdRef = useRef(selectedId);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (preselectConvId) {
      setSelectedId(preselectConvId);
      setShowNew(false);
      setTimeout(() => replyInputRef.current?.focus(), 120);
    }
  }, [preselectConvId]);

  useEffect(() => {
    if (preselectMerchantId && !preselectConvId && roleMode === 'buyer') {
      setNewType('buyer_merchant');
      setSelectedMerchantId(preselectMerchantId);
      setShowNew(true);
    }
  }, [preselectMerchantId, preselectConvId, roleMode]);

  useEffect(() => {
    if (roleMode === 'merchant') {
      setNewType(merchantInfo?.agent_team_id ? 'merchant_agent' : 'buyer_admin');
    }
  }, [roleMode, merchantInfo?.agent_team_id]);

  // Load merchant list once (for buyer to pick any active store, or agent to pick their team's stores)
  useEffect(() => {
    if (!supabase) return;
    if (roleMode === 'buyer') {
      supabase
        .from('merchants')
        .select('id, store_name, slug')
        .eq('status', 'active')
        .order('store_name')
        .then(({ data }) => {
          const list = data || [];
          setStores(list);
          setSelectedMerchantId((prev) => prev || list[0]?.id || '');
        })
        .catch(() => {});
    } else if (roleMode === 'agent_admin' && agentTeamInfo?.id) {
      supabase
        .from('merchants')
        .select('id, store_name, slug')
        .eq('agent_team_id', agentTeamInfo.id)
        .order('store_name')
        .then(({ data }) => {
          const list = data || [];
          setStores(list);
          setSelectedMerchantId((prev) => prev || list[0]?.id || '');
        })
        .catch(() => {});
    }
  }, [roleMode, agentTeamInfo?.id]);

  const loadConversations = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchMyConversations(user.id, roleMode, {
        merchantId: merchantInfo?.id,
        agentTeamId: agentTeamInfo?.id,
      });
      setConversations(list);
      setSelectedId((prev) => {
        if (preselectConvId && list.some((c) => c.id === preselectConvId)) {
          return preselectConvId;
        }
        return prev || list[0]?.id || null;
      });
    } catch (err) {
      setError(err.message || '加载对话列表失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id, roleMode, merchantInfo?.id, agentTeamInfo?.id]);

  const loadMessages = useCallback(
    async (convId) => {
      if (!convId || !user?.id) return;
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

  // Realtime updates for incoming messages
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const channel = supabase
      .channel(`multiparty-chat-${roleMode}-${user.id}`)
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
  }, [user?.id, roleMode, loadMessages, loadConversations]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!firstBody.trim()) return;
    setError('');
    setSending(true);
    try {
      let opts;
      if (roleMode === 'buyer') {
        opts = {
          conversationType: newType,
          merchantId: newType === 'buyer_merchant' ? selectedMerchantId || null : null,
        };
      } else if (roleMode === 'merchant') {
        if (newType === 'merchant_agent' && merchantInfo?.agent_team_id) {
          opts = {
            conversationType: 'merchant_agent',
            merchantId: merchantInfo.id,
            agentTeamId: merchantInfo.agent_team_id,
          };
        } else {
          opts = {
            conversationType: 'buyer_admin',
            merchantId: merchantInfo?.id || null,
          };
        }
      } else {
        if (newType === 'merchant_agent' && selectedMerchantId) {
          opts = {
            conversationType: 'merchant_agent',
            merchantId: selectedMerchantId,
            agentTeamId: agentTeamInfo?.id || null,
          };
        } else {
          opts = {
            conversationType: 'agent_admin',
            agentTeamId: agentTeamInfo?.id || null,
          };
        }
      }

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

  const handleStatusChange = async (convId, nextStatus) => {
    setError('');
    try {
      await updateConversationStatus(convId, nextStatus);
      await loadConversations();
    } catch (err) {
      setError(err.message || '更新会话状态失败');
    }
  };

  const activeConv = conversations.find((c) => c.id === selectedId);
  const canNegotiateInConv = Boolean(
    activeConv &&
      activeConv.conversation_type === 'buyer_merchant' &&
      activeConv.merchant_id &&
      activeConv.status !== 'closed' &&
      (roleMode === 'buyer' || roleMode === 'merchant')
  );
  const negotiationViewerSide = canNegotiateInConv
    ? roleMode === 'merchant'
      ? 'merchant'
      : 'buyer'
    : null;

  const handleSendStoreProductInquiry = async (productPayload, customIntro) => {
    if (!selectedId || !user?.id) return;
    const body = buildProductInquiryMessage(
      productPayload,
      customIntro || '你好，我想询问这款商品，如果买多一点有折扣吗？'
    );
    await sendSupportMessage(selectedId, user.id, body);
    await loadMessages(selectedId);
    await loadConversations();
  };

  const handleCreateOffer = async ({
    productId,
    variantId,
    quantity,
    offeredUnitPriceMYR,
    note,
    addressId,
    shippingSnapshot,
  }) => {
    if (!selectedId) return;
    await createChatPriceOffer({
      conversationId: selectedId,
      productId,
      variantId,
      quantity,
      offeredUnitPriceMYR,
      note,
      asMerchant: roleMode === 'merchant',
      addressId,
      shippingSnapshot,
    });
    await loadMessages(selectedId);
    await loadConversations();
  };

  const handleBuyerPayEscrowOffer = async ({ offerId, addressId, shippingSnapshot }) => {
    if (!selectedId) return;
    await buyerPayAndFreezeOffer({
      offerId,
      addressId,
      shippingSnapshot,
    });
    await loadMessages(selectedId);
    await loadConversations();
  };

  const handleOpenBuyerPayModal = (offerPayload) => {
    setOfferModalState({
      open: true,
      mode: 'pay_escrow',
      productId: offerPayload.product_id || '',
      variantId: offerPayload.variant_id || '',
      quantity: offerPayload.quantity || 1,
      price: offerPayload.offered_unit_price_myr || '',
      payEscrowOffer: offerPayload,
    });
  };

  const handleRespondOffer = async (offerPayload, action) => {
    const escrowAmt = Number(offerPayload.escrow_amount_myr || 0);
    const confirmMap = {
      accept: `确认接单（${offerPayload.quantity}件 × RM ${Number(offerPayload.offered_unit_price_myr).toFixed(2)}）？系统将校验您的店铺库存并扣减库存生成托管订单，货款在买家确认收货后自动下放至收益钱包。`,
      reject:
        escrowAmt > 0
          ? `确认拒绝该协商开价？平台将立即把买家已冻结的 RM ${escrowAmt.toFixed(2)} 全额退回至买家钱包。`
          : '确认拒绝该报价？双方仍可继续协商或重新发起开价。',
      cancel:
        escrowAmt > 0
          ? `确认撤回该开价？平台将立即把冻结的 RM ${escrowAmt.toFixed(2)} 全额退回至您的钱包。`
          : '确认撤回您发起的该笔报价？',
    };
    if (!window.confirm(confirmMap[action] || '确认执行操作？')) return;
    setBusyOfferId(offerPayload.id);
    setError('');
    try {
      await respondChatPriceOffer({
        offerId: offerPayload.id,
        action,
        asMerchant: roleMode === 'merchant',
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
      payEscrowOffer: null,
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
      payEscrowOffer: null,
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
      {error && (
        <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[520px]">
        <div className="md:col-span-4 border-r border-slate-200 flex flex-col">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">
              会话列表 ({conversations.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={loadConversations}
                title="刷新会话"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> 发起沟通
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 overflow-y-auto flex-1 max-h-[520px]">
            {loading ? (
              <div className="p-4 text-xs text-slate-400">加载中...</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                暂无会话，点击右上角「发起沟通」
              </div>
            ) : (
              conversations.map((c) => {
                const peerPrefix =
                  roleMode === 'merchant' && c.conversation_type === 'buyer_merchant'
                    ? c.profiles?.full_name || '买家'
                    : c.merchants?.store_name || c.agent_teams?.name || '';
                return (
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
                      {peerPrefix ? `${peerPrefix} · ` : ''}
                      {c.subject}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {formatChatPreview(c.last_message_preview) || '暂无消息'}
                    </div>
                  </button>
                );
              })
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

              {roleMode === 'merchant' && (
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">沟通对象</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    {merchantInfo?.agent_team_id && (
                      <option value="merchant_agent">联系所属代理团队负责人</option>
                    )}
                    <option value="buyer_admin">联系平台官方总部客服</option>
                  </select>
                </div>
              )}

              {roleMode === 'agent_admin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">沟通对象</label>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="agent_admin">联系平台总部管理员</option>
                      {stores.length > 0 && (
                        <option value="merchant_agent">主动联系旗下商家</option>
                      )}
                    </select>
                  </div>
                  {newType === 'merchant_agent' && stores.length > 0 && (
                    <div>
                      <label className="block text-slate-600 font-semibold mb-1">选择团队商家</label>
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
                  className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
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
              <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/70">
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
                    {CONVERSATION_TYPE_LABELS[activeConv.conversation_type] ||
                      activeConv.conversation_type}{' '}
                    · {SUPPORT_STATUS_LABELS[activeConv.status] || activeConv.status}
                  </div>
                </div>
                {activeConv.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(activeConv.id, 'resolved')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> 标记已解决
                  </button>
                )}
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
                        <ChatMessageBody
                          body={m.body}
                          darkBubble={mine}
                          offersById={offersById}
                          viewerSide={negotiationViewerSide}
                          onRespondOffer={canNegotiateInConv ? handleRespondOffer : null}
                          onCounterOffer={canNegotiateInConv ? handleCounterOffer : null}
                          onBuyerPayOffer={
                            canNegotiateInConv && negotiationViewerSide === 'buyer'
                              ? handleOpenBuyerPayModal
                              : null
                          }
                          onOfferProductCard={canNegotiateInConv ? handleOfferFromProductCard : null}
                          busyOfferId={busyOfferId}
                        />
                        {m.attachment_url && (
                          <a href={m.attachment_url} target="_blank" rel="noreferrer" className="block">
                            <img
                              src={m.attachment_url}
                              alt="聊天附件"
                              className="max-w-[200px] rounded-lg border border-white/20"
                            />
                          </a>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1">
                        {mine ? '我' : ROLE_LABELS[m.sender_role] || m.sender_role} ·{' '}
                        {formatDateTimeMY(m.created_at)}
                      </span>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {activeConv.status === 'closed' ? (
                <div className="p-3.5 border-t border-slate-100 bg-slate-50 text-center text-xs text-slate-500">
                  该会话已关闭，如需继续沟通请点击左上角「发起沟通」开启新会话。
                </div>
              ) : (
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
                  {canNegotiateInConv && (
                    <div className="flex flex-wrap items-center gap-2">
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
                            payEscrowOffer: null,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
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
                            payEscrowOffer: null,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 text-[11px] font-semibold"
                      >
                        <Handshake className="w-3.5 h-3.5" />
                        {roleMode === 'buyer' ? '向商家开价' : '给买家报价'}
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
                      ref={replyInputRef}
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={uploadingImg ? '图片上传中...' : '输入想询问的详情或回复内容...'}
                      className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-brand-500"
                    />
                    <button
                      type="submit"
                      disabled={sending || uploadingImg || (!replyText.trim() && !attachmentUrl)}
                      className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" /> 发送
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      <StoreCatalogOfferModal
        open={offerModalState.open}
        onClose={() =>
          setOfferModalState((prev) => ({ ...prev, open: false, payEscrowOffer: null }))
        }
        merchantId={activeConv?.merchant_id || ''}
        storeName={activeConv?.merchants?.store_name || '当前店铺'}
        viewerSide={negotiationViewerSide || 'buyer'}
        buyerUserId={roleMode === 'buyer' ? user?.id : null}
        initialMode={offerModalState.mode}
        initialProductId={offerModalState.productId}
        initialVariantId={offerModalState.variantId}
        initialQuantity={offerModalState.quantity}
        initialPrice={offerModalState.price}
        payEscrowOffer={offerModalState.payEscrowOffer}
        onSendProductInquiry={handleSendStoreProductInquiry}
        onSubmitOffer={handleCreateOffer}
        onPayEscrowOffer={handleBuyerPayEscrowOffer}
      />
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, CheckCheck, Megaphone, Send, RefreshCw, Trash2, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { ORDER_STATUS_LABELS, ROLES } from '../../lib/constants.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import { supabase } from '../../lib/supabase.js';
import {
  NOTIFICATION_CATEGORY_LABELS,
  adminBroadcastNotification,
  agentBroadcastTeamNotification,
  fetchMyNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/notificationService.js';
import PushNotificationSettingsCard from './PushNotificationSettingsCard.jsx';

function formatNotificationBody(raw) {
  if (!raw) return '';
  let text = String(raw);
  text = text.replace(
    /(当前状态|订单状态|状态)(：|:)\s*(pending|paid|processing|shipped|delivered|refunded|cancelled)\b/gi,
    (_, prefix, colon, code) =>
      `${prefix}${colon}${ORDER_STATUS_LABELS[code.toLowerCase()] || code}`
  );
  text = text
    .replace(/\s*[·,，|]?\s*运单号[：:]\s*(?=$|[。，,.·])/g, '')
    .replace(/\s*[·,，|]?\s*物流[：:]\s*(?=$|[。，,.·])/g, '')
    .trim();
  return text;
}

export default function NotificationCenterPanel() {
  const { user, profile, isAuthenticated } = useAuth();
  const [items, setItems] = useState([]);
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [targetRole, setTargetRole] = useState('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [broadcastErr, setBroadcastErr] = useState('');

  const isSuperAdmin = profile?.role === ROLES.SUPER_ADMIN;
  const isAgentAdmin = profile?.role === ROLES.AGENT_ADMIN;

  const notifyBadgeUpdate = () => {
    window.dispatchEvent(new Event('myyoupin:notifications-updated'));
  };

  const load = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [list, dbUnread] = await Promise.all([
        fetchMyNotifications(user.id, 100),
        fetchUnreadNotificationCount(user.id).catch(() => null),
      ]);
      setItems(list);
      const localUnread = list.filter((n) => !n.is_read).length;
      setTotalUnreadCount(typeof dbUnread === 'number' ? Math.max(dbUnread, localUnread) : localUnread);
    } catch (err) {
      setError(err.message || '加载消息通知失败');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkRead = async (id) => {
    try {
      const target = items.find((n) => n.id === id);
      await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      if (target && !target.is_read) {
        setTotalUnreadCount((prev) => Math.max(0, prev - 1));
      }
      notifyBadgeUpdate();
    } catch (err) {
      setError(err.message || '标记已读失败');
    }
  };

  const handleMarkAll = async () => {
    if (!user?.id || markingAll) return;
    setMarkingAll(true);
    setError('');
    setNotice('');
    try {
      await markAllNotificationsRead(user.id);
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setTotalUnreadCount(0);
      setNotice('已将全部未读消息标记为已读。');
      notifyBadgeUpdate();
    } catch (err) {
      setError(err.message || '全部标记已读失败');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (id) => {
    if (!supabase) return;
    try {
      const target = items.find((n) => n.id === id);
      const { error: delErr } = await supabase
        .from('notifications')
        .delete()
        .eq('id', id)
        .eq('recipient_id', user.id);
      if (delErr) throw delErr;
      setItems((prev) => prev.filter((n) => n.id !== id));
      if (target && !target.is_read) {
        setTotalUnreadCount((prev) => Math.max(0, prev - 1));
      }
      notifyBadgeUpdate();
    } catch (err) {
      setError(err.message || '删除消息失败');
    }
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSending(true);
    setStatusMsg('');
    setBroadcastErr('');
    try {
      const res = isSuperAdmin
        ? await adminBroadcastNotification({
            targetRole,
            title: title.trim(),
            body: body.trim(),
            linkUrl: linkUrl.trim(),
          })
        : await agentBroadcastTeamNotification({
            title: title.trim(),
            body: body.trim(),
            linkUrl: linkUrl.trim() || '/merchant/notifications',
          });
      setTitle('');
      setBody('');
      setLinkUrl('');
      setStatusMsg(`已成功推送站内通知给 ${res?.sent_count || 0} 位账号。`);
      await load();
      notifyBadgeUpdate();
    } catch (err) {
      setBroadcastErr(err.message || '推送失败');
    } finally {
      setSending(false);
    }
  };

  if (!isAuthenticated || !user?.id) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 mx-auto flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">请先登录查看消息与公告</h2>
          <p className="text-xs text-slate-500">登录后即可接收订单物流、付款核验、售后维权与系统公告。</p>
        </div>
        <Link
          to="/login"
          state={{ from: '/notifications' }}
          className="inline-block px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold"
        >
          前往登录
        </Link>
      </div>
    );
  }

  const filtered = items.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    if (filter !== 'all') return n.category === filter;
    return true;
  });

  const localUnreadCount = items.filter((n) => !n.is_read).length;
  const unreadCount = Math.max(totalUnreadCount, localUnreadCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-brand-500" /> 消息与公告中心
          </h2>
          <p className="text-xs text-slate-500">
            实时接收订单进度、付款核验、物流发货、售后维权、钱包账单与平台官方公告
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
          <button
            type="button"
            onClick={handleMarkAll}
            disabled={markingAll || unreadCount === 0}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              unreadCount > 0
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                : 'border border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
            } disabled:opacity-60`}
          >
            <CheckCheck className="w-4 h-4" />
            {markingAll
              ? '处理中...'
              : unreadCount > 0
                ? `全部已读 (${unreadCount})`
                : '已全部已读'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
        </div>
      )}

      <PushNotificationSettingsCard />

      {(isSuperAdmin || isAgentAdmin) && (
        <form
          onSubmit={handleBroadcast}
          className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Megaphone className="w-4 h-4 text-brand-500" />
            {isSuperAdmin ? '发送全站或分角色系统公告' : '向旗下代理团队商家发送通知公告'}
          </div>
          {statusMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
              {statusMsg}
            </div>
          )}
          {broadcastErr && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {broadcastErr}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="公告标题，例如：双12物流截单与运费补贴通知"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            {isSuperAdmin && (
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">全部活跃用户（全站广播）</option>
                <option value="buyer">仅买家账号</option>
                <option value="merchant">仅入驻商家</option>
                <option value="agent_admin">仅代理管理员</option>
              </select>
            )}
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="跳转链接（选填，例如 /products 或 /buyer/orders）"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>
          <textarea
            rows={2}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="输入公告正文内容..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> {sending ? '推送中...' : '立即群发通知'}
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all', label: '全部消息' },
            { key: 'unread', label: `未读 (${unreadCount})` },
            { key: 'order', label: '订单物流' },
            { key: 'payment', label: '支付结算' },
            { key: 'after_sales', label: '售后维权' },
            { key: 'wallet', label: '资金钱包' },
            { key: 'support', label: '客服消息' },
            { key: 'announcement', label: '系统公告' },
            { key: 'system', label: '系统通知' },
          ].map((tabItem) => (
            <button
              key={tabItem.key}
              type="button"
              onClick={() => setFilter(tabItem.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                filter === tabItem.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleMarkAll}
          disabled={markingAll || unreadCount === 0}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition shrink-0 ${
            unreadCount > 0
              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
              : 'bg-slate-50 text-slate-400 border border-slate-200 cursor-not-allowed'
          } disabled:opacity-60`}
        >
          <CheckCheck className="w-3.5 h-3.5" />
          {markingAll
            ? '标记中...'
            : unreadCount > 0
              ? `一键全部已读 (${unreadCount})`
              : '全部已读'}
        </button>
      </div>

      {loading ? (
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          当前分类下暂无站内通知
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => {
            const isExternal = /^https?:\/\//i.test(n.link_url || '');
            return (
              <div
                key={n.id}
                className={`bg-white border rounded-2xl p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  n.is_read ? 'border-slate-200 opacity-85' : 'border-brand-300 bg-brand-50/20'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                      {NOTIFICATION_CATEGORY_LABELS[n.category] || n.category}
                    </span>
                    {!n.is_read && (
                      <span className="w-2 h-2 rounded-full bg-brand-500 inline-block" />
                    )}
                    <span className="text-sm font-bold text-slate-900">{n.title}</span>
                  </div>
                  <p className="text-xs text-slate-600">{formatNotificationBody(n.body)}</p>
                  <div className="text-[11px] text-slate-400">
                    {formatDateTimeMY(n.created_at)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {n.link_url &&
                    (isExternal ? (
                      <a
                        href={n.link_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => !n.is_read && handleMarkRead(n.id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-brand-600 text-white text-xs font-semibold"
                      >
                        查看详情
                      </a>
                    ) : (
                      <Link
                        to={n.link_url}
                        onClick={() => !n.is_read && handleMarkRead(n.id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-brand-600 text-white text-xs font-semibold"
                      >
                        查看详情
                      </Link>
                    ))}
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium"
                    >
                      <Check className="w-3.5 h-3.5" /> 已读
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(n.id)}
                    title="删除消息"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

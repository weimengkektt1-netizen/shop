import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, CheckCheck, Megaphone, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { ROLES } from '../../lib/constants.js';
import { formatDateTimeMY } from '../../lib/formatters.js';
import {
  NOTIFICATION_CATEGORY_LABELS,
  adminBroadcastNotification,
  agentBroadcastTeamNotification,
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/notificationService.js';

export default function NotificationCenterPanel() {
  const { user, profile } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [targetRole, setTargetRole] = useState('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const isSuperAdmin = profile?.role === ROLES.SUPER_ADMIN;
  const isAgentAdmin = profile?.role === ROLES.AGENT_ADMIN;

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const list = await fetchMyNotifications(user.id, 60);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkRead = async (id) => {
    await markNotificationRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const handleMarkAll = async () => {
    await markAllNotificationsRead(user.id);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSending(true);
    setStatusMsg('');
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
    } catch (err) {
      setStatusMsg(err.message || '推送失败');
    } finally {
      setSending(false);
    }
  };

  const filtered = items.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    if (filter !== 'all') return n.category === filter;
    return true;
  });

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-brand-500" /> 消息与公告中心
          </h2>
          <p className="text-xs text-slate-500">
            实时接收订单进度、物流发货、售后维权、钱包账单与平台官方公告
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <CheckCheck className="w-4 h-4 text-emerald-600" /> 全部标为已读 ({unreadCount})
          </button>
        )}
      </div>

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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="公告标题，例如：双12物流截单与运费补贴通知"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
            {isSuperAdmin ? (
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
            ) : (
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="跳转链接（选填，默认 /merchant/notifications）"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
            )}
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
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold"
          >
            <Send className="w-3.5 h-3.5" /> {sending ? '推送中...' : '立即群发通知'}
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all', label: '全部消息' },
          { key: 'unread', label: `未读 (${unreadCount})` },
          { key: 'order', label: '订单物流' },
          { key: 'after_sales', label: '售后维权' },
          { key: 'wallet', label: '资金钱包' },
          { key: 'announcement', label: '系统公告' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
              filter === t.key
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          当前分类下暂无站内通知
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => (
            <div
              key={n.id}
              className={`bg-white border rounded-2xl p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.is_read ? 'border-slate-200 opacity-80' : 'border-brand-300 bg-brand-50/20'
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
                <p className="text-xs text-slate-600">{n.body}</p>
                <div className="text-[11px] text-slate-400">
                  {formatDateTimeMY(n.created_at)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link_url && (
                  <Link
                    to={n.link_url}
                    onClick={() => !n.is_read && handleMarkRead(n.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-brand-600 text-white text-xs font-semibold"
                  >
                    查看详情
                  </Link>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium"
                  >
                    <Check className="w-3.5 h-3.5" /> 已读
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, MessageCircle, Package, Volume2, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { isSupabaseConfigured, supabase } from '../../lib/supabase.js';
import {
  bindAudioUnlockOnFirstGesture,
  playNotificationChime,
} from '../../lib/notificationSound.js';
import {
  registerAppServiceWorker,
  syncExistingPushSubscriptionIfGranted,
} from '../../services/pushNotificationService.js';
import { fetchMyNotifications, markNotificationRead } from '../../services/notificationService.js';
import { isNativeAndroidApp, nativeShowNotification } from '../../lib/nativeApp.js';

const MAX_TOASTS = 3;

export default function RealtimeNotificationHost() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [toasts, setToasts] = useState([]);
  const seenIdsRef = useRef(new Set());
  const mountedAtRef = useRef(Date.now());
  const realtimeReadyRef = useRef(false);

  // Register Service Worker & unlock audio once globally
  useEffect(() => {
    registerAppServiceWorker();
    bindAudioUnlockOnFirstGesture();
  }, []);

  // Re-bind existing browser push subscription to newly logged-in account
  useEffect(() => {
    if (isSupabaseConfigured && isAuthenticated && user?.id) {
      syncExistingPushSubscriptionIfGranted();
    }
  }, [isAuthenticated, user?.id]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushIncomingNotification = useCallback(
    (notif) => {
      if (!notif?.id) return;
      if (seenIdsRef.current.has(notif.id)) return;
      seenIdsRef.current.add(notif.id);
      if (seenIdsRef.current.size > 200) {
        const firstKey = seenIdsRef.current.values().next().value;
        if (firstKey) seenIdsRef.current.delete(firstKey);
      }

      playNotificationChime(notif.category || 'order');
      if (isNativeAndroidApp()) {
        nativeShowNotification(
          notif.title || '大马优品新提醒',
          notif.body || '您有一条新的订单或消息提醒，点击查看详情。',
          notif.link_url || '/notifications'
        );
      }
      window.dispatchEvent(new Event('myyoupin:notifications-updated'));

      setToasts((prev) => [notif, ...prev].slice(0, MAX_TOASTS));
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== notif.id));
      }, 9000);
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !isAuthenticated || !user?.id) {
      setToasts([]);
      seenIdsRef.current.clear();
      return;
    }

    mountedAtRef.current = Date.now();
    realtimeReadyRef.current = false;

    // Pre-seed currently existing notification IDs so old unread items don't ring on page load
    fetchMyNotifications(user.id, 30)
      .then((list) => {
        for (const item of list) {
          if (item?.id) seenIdsRef.current.add(item.id);
        }
      })
      .catch(() => {});

    const channel = supabase
      .channel(`realtime-notifications:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload?.new;
          if (row?.id) {
            pushIncomingNotification(row);
          }
        }
      )
      .subscribe((status) => {
        realtimeReadyRef.current = status === 'SUBSCRIBED';
      });

    // Gentle fallback poll (15s) in case mobile browser suspends WebSocket
    const pollTimer = setInterval(async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const latest = await fetchMyNotifications(user.id, 5);
        for (const item of latest) {
          if (!item?.id || seenIdsRef.current.has(item.id)) continue;
          const createdMs = new Date(item.created_at).getTime();
          if (Number.isFinite(createdMs) && createdMs >= mountedAtRef.current - 5000) {
            pushIncomingNotification(item);
          } else {
            seenIdsRef.current.add(item.id);
          }
        }
      } catch {
        // ignore transient network errors
      }
    }, 15000);

    return () => {
      clearInterval(pollTimer);
      supabase.removeChannel(channel);
    };
  }, [isAuthenticated, user?.id, pushIncomingNotification]);

  if (toasts.length === 0) return null;

  const handleOpenToast = async (notif) => {
    dismissToast(notif.id);
    try {
      await markNotificationRead(notif.id);
      window.dispatchEvent(new Event('myyoupin:notifications-updated'));
    } catch {
      // non-blocking
    }
    if (notif.link_url) {
      navigate(notif.link_url);
    }
  };

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2.5 sm:w-[360px] pointer-events-none"
    >
      {toasts.map((notif) => {
        const isOrder = notif.category === 'order' || notif.category === 'payment';
        const isSupport = notif.category === 'support';
        const Icon = isOrder ? Package : isSupport ? MessageCircle : Bell;
        return (
          <div
            key={notif.id}
            className="pointer-events-auto bg-white/95 backdrop-blur border border-brand-200 rounded-2xl shadow-xl p-3.5 flex items-start gap-3 animate-fade-in"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isOrder
                  ? 'bg-emerald-50 text-emerald-600'
                  : isSupport
                    ? 'bg-brand-50 text-brand-600'
                    : 'bg-sky-50 text-sky-600'
              }`}
            >
              <Icon className="w-5 h-5" />
            </div>
            <button
              type="button"
              onClick={() => handleOpenToast(notif)}
              className="flex-1 min-w-0 text-left"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-slate-900 truncate">
                  {notif.title || '新通知'}
                </span>
                <Volume2 className="w-3 h-3 text-brand-500 shrink-0" />
              </div>
              {notif.body && (
                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 leading-relaxed">
                  {notif.body}
                </p>
              )}
              <span className="inline-block text-[11px] font-semibold text-brand-600 mt-1">
                点击立即查看 →
              </span>
            </button>
            <button
              type="button"
              onClick={() => dismissToast(notif.id)}
              aria-label="关闭提醒"
              className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

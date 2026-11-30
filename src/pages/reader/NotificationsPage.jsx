import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/api';
import { fetchCustomerAccess } from '../../services/storyService';
import {
  enableBrowserNotifications,
  getBrowserNotifyPermission,
  isBrowserNotifyEnabled,
  isBrowserNotifySupported,
  setBrowserNotifyEnabled,
} from '../../utils/browserNotify';
import { buildUpdateNotifications } from '../../utils/notificationsFeed';
import { SmoothHeight } from '../../components/SmoothMotion';

export default function NotificationsPage({ stories = [], recentChapters = [] }) {
  const { customer } = useAuth();
  const [tab, setTab] = useState('all');
  const [personalNotifs, setPersonalNotifs] = useState([]);
  const [loadingPersonal, setLoadingPersonal] = useState(false);
  const [userAccess, setUserAccess] = useState({ follows: {}, books: {}, purchases: {} });
  const mailReadKey = `meow_mail_read_${customer?.id || 'guest'}`;
  const [readIds, setReadIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`meow_mail_read_${customer?.id || 'guest'}`) || '{}') || {};
    } catch {
      return {};
    }
  });
  const [notifyEnabled, setNotifyEnabled] = useState(() => isBrowserNotifyEnabled());
  const [notifyPerm, setNotifyPerm] = useState(() => getBrowserNotifyPermission());
  const [hint, setHint] = useState('');

  useEffect(() => {
    try {
      setReadIds(JSON.parse(localStorage.getItem(mailReadKey) || '{}') || {});
    } catch {
      setReadIds({});
    }
  }, [mailReadKey]);

  useEffect(() => {
    if (!customer?.id) {
      setUserAccess({ follows: {}, books: {}, purchases: {} });
      setPersonalNotifs([]);
      return;
    }
    fetchCustomerAccess(customer.id).then(setUserAccess).catch(() => {});
    setLoadingPersonal(true);
    workerApi
      .customerNotifications()
      .then((res) => {
        const items = Array.isArray(res?.notifications)
          ? res.notifications
          : Array.isArray(res?.items)
          ? res.items
          : [];
        setPersonalNotifs(items);
      })
      .catch(() => {})
      .finally(() => setLoadingPersonal(false));
  }, [customer?.id]);

  const updateItems = useMemo(
    () =>
      buildUpdateNotifications({
        stories,
        recentChapters,
        readIds,
        filterMode: tab === 'followed' ? 'followed' : tab === 'bought' ? 'bought' : 'all',
        userAccess,
      }),
    [stories, recentChapters, readIds, tab, userAccess]
  );

  const unreadPersonalCount = personalNotifs.filter((n) => !n.read).length;

  const markRead = (id) => {
    setReadIds((p) => {
      const next = { ...p, [id]: true };
      try {
        localStorage.setItem(mailReadKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const markAllRead = () => {
    const next = { ...readIds };
    updateItems.forEach((it) => {
      next[it.id] = true;
    });
    setReadIds(next);
    try {
      localStorage.setItem(mailReadKey, JSON.stringify(next));
    } catch {}
    if (customer?.id && unreadPersonalCount > 0) {
      setPersonalNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
      workerApi.markNotificationsRead('').catch(() => {});
    }
  };

  const handleToggleNotify = async () => {
    if (notifyEnabled && notifyPerm === 'granted') {
      setBrowserNotifyEnabled(false);
      setNotifyEnabled(false);
      setHint('Đã tạm tắt thông báo trình duyệt.');
      return;
    }
    const res = await enableBrowserNotifications();
    setNotifyPerm(res.permission || getBrowserNotifyPermission());
    setNotifyEnabled(Boolean(res.ok));
    if (res.ok) {
      setHint('Đã bật! Web sẽ báo ngay khi có truyện mới, chương mới hoặc phản hồi mới.');
    } else if (res.reason === 'denied') {
      setHint('Trình duyệt đang chặn thông báo, bạn mở quyền Thông báo ở biểu tượng ổ khóa thanh địa chỉ nhé.');
    } else {
      setHint('Không bật được thông báo trên trình duyệt này.');
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-4 pb-10 text-xs">
      <section className="space-y-3 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-rimuru-500" />
            <div>
              <h1 className="text-base font-extrabold text-rimuru-700 dark:text-rimuru-300">
                Hộp thư &amp; Thông báo Meow
              </h1>
              <p className="text-[11px] opacity-70">
                Theo dõi truyện mới, chương mới cập nhật và thông báo cá nhân của bạn
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isBrowserNotifySupported() && (
              <button
                type="button"
                onClick={handleToggleNotify}
                className={`rounded-btn border px-3 py-1.5 font-bold ${
                  notifyEnabled && notifyPerm === 'granted'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'border-rimuru-200 bg-rimuru-50 text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200'
                }`}
              >
                {notifyEnabled && notifyPerm === 'granted' ? '🔔 Đang bật thông báo' : '🔕 Bật thông báo'}
              </button>
            )}
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Đánh dấu tất cả đã đọc</span>
            </button>
          </div>
        </div>

        {hint && (
          <div className="rounded-btn bg-rimuru-50 px-3 py-2 font-semibold text-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200">
            {hint}
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'all', label: 'Chung' },
            { id: 'followed', label: 'Theo dõi' },
            { id: 'personal', label: unreadPersonalCount > 0 ? `Cá nhân (${unreadPersonalCount})` : 'Cá nhân' },
            { id: 'bought', label: 'Đã mua' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`truncate rounded-btn border py-2 font-bold ${
                tab === t.id
                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                  : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-400 dark:border-rimuru-800 dark:bg-rimuru-800/50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-3.5 sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <SmoothHeight>
          <div key={tab} className="animate-rm-tab space-y-2">
        {tab === 'personal' ? (
          !customer?.id ? (
            <div className="py-10 text-center opacity-70">
              Đăng nhập để xem thông báo duyệt nạp, quà VIP và phản hồi bình luận của bạn.
            </div>
          ) : loadingPersonal ? (
            <div className="py-10 text-center opacity-70">Đang tải thông báo...</div>
          ) : personalNotifs.length === 0 ? (
            <div className="py-10 text-center opacity-70">Chưa có thông báo cá nhân nào.</div>
          ) : (
            personalNotifs.map((n) => (
              <Link
                key={n.id}
                to={n.url || '/'}
                onClick={() => {
                  if (!n.read) {
                    setPersonalNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                    workerApi.markNotificationsRead(n.id).catch(() => {});
                  }
                }}
                className="flex items-start gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-3 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
              >
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-btn bg-rimuru-500/15 text-sm text-rimuru-600 dark:text-rimuru-300">
                  {String(n.type || '').includes('vip')
                    ? '👑'
                    : String(n.type || '').includes('topup') || String(n.type || '').includes('admin')
                    ? '💎'
                    : '💬'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-rimuru-800 dark:text-rimuru-100">{n.title || 'Thông báo'}</div>
                  {n.body && <div className="mt-0.5 opacity-85">{n.body}</div>}
                  {n.createdAt ? (
                    <div className="mt-1 text-[10px] opacity-60">
                      {new Date(Number(n.createdAt)).toLocaleString('vi-VN')}
                    </div>
                  ) : null}
                </div>
                {!n.read && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rimuru-500" />}
              </Link>
            ))
          )
        ) : updateItems.length === 0 ? (
          <div className="py-10 text-center opacity-70">Chưa có cập nhật truyện hoặc chương mới nào.</div>
        ) : (
          updateItems.map((it) => (
            <Link
              key={it.id}
              to={it.url}
              onClick={() => markRead(it.id)}
              className="flex items-center gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2.5 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
            >
              <div className="h-14 w-10 shrink-0 overflow-hidden rounded-tag border border-rimuru-200 bg-rimuru-100 dark:border-rimuru-800 dark:bg-rimuru-800">
                {it.cover && <img src={it.cover} alt={it.storyTitle} loading="lazy" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`shrink-0 rounded-tag px-1.5 py-0.5 text-[9px] font-bold text-white ${
                      it.kind === 'chapter' ? 'bg-rimuru-500' : 'bg-rose-500'
                    }`}
                  >
                    {it.kind === 'chapter' ? 'CHƯƠNG MỚI' : 'TRUYỆN MỚI'}
                  </span>
                  <div className="truncate font-bold text-rimuru-800 dark:text-rimuru-100">{it.title}</div>
                </div>
                <div className="mt-0.5 truncate opacity-80">{it.desc}</div>
                {it.createdAt > 0 && (
                  <div className="mt-0.5 text-[10px] opacity-60">
                    {new Date(it.createdAt).toLocaleString('vi-VN')}
                  </div>
                )}
              </div>
              {it.unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rimuru-500" />}
            </Link>
          ))
        )}
          </div>
        </SmoothHeight>
      </section>
    </div>
  );
}

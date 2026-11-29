const NOTIFY_OPT_IN_KEY = 'meow_browser_notify_enabled_v1';
const NOTIFIED_IDS_KEY = 'meow_browser_notified_ids_v1';

export function isBrowserNotifySupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotifyPermission() {
  if (!isBrowserNotifySupported()) return 'unsupported';
  return Notification.permission;
}

export function isBrowserNotifyEnabled() {
  if (!isBrowserNotifySupported()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    return localStorage.getItem(NOTIFY_OPT_IN_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBrowserNotifyEnabled(enabled) {
  try {
    if (enabled) localStorage.setItem(NOTIFY_OPT_IN_KEY, '1');
    else localStorage.removeItem(NOTIFY_OPT_IN_KEY);
  } catch {}
}

export async function enableBrowserNotifications() {
  if (!isBrowserNotifySupported()) {
    return { ok: false, reason: 'unsupported', message: 'Trình duyệt này chưa hỗ trợ thông báo đẩy.' };
  }
  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    setBrowserNotifyEnabled(false);
    return {
      ok: false,
      reason: perm,
      message: 'Trình duyệt đang chặn thông báo. Hãy bật quyền Thông báo trong cài đặt trang web của trình duyệt.',
    };
  }
  setBrowserNotifyEnabled(true);
  return { ok: true, reason: 'granted', message: 'Đã bật thông báo trình duyệt!' };
}

export function hasNotifiedId(id) {
  if (!id) return false;
  try {
    const arr = JSON.parse(localStorage.getItem(NOTIFIED_IDS_KEY) || '[]');
    return Array.isArray(arr) && arr.includes(String(id));
  } catch {
    return false;
  }
}

export function markNotifiedId(id) {
  if (!id) return;
  try {
    const arr = JSON.parse(localStorage.getItem(NOTIFIED_IDS_KEY) || '[]');
    const list = Array.isArray(arr) ? arr : [];
    const s = String(id);
    if (!list.includes(s)) {
      list.push(s);
      localStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify(list.slice(-80)));
    }
  } catch {}
}

export async function showBrowserNotification({
  title = 'Ổ Lười Nhỏ Của Meow',
  body = '',
  url = '/',
  icon = '/icon-192.png',
  tag = '',
}) {
  if (!isBrowserNotifyEnabled()) return false;
  const options = {
    body,
    icon: icon || '/icon-192.png',
    badge: '/icon-192.png',
    tag: tag || undefined,
    data: { url: url || '/' },
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      if (url && url !== window.location.pathname + window.location.search) {
        window.location.href = url;
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

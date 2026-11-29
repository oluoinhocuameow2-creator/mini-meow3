import { fbDelete, fbGet, fbPost } from './firebase.js';

const MAX_USER_NOTIFICATIONS = 30;

/**
 * Stores a personal notification for a customer under `/meowUserNotifications/<cid>`
 * and trims older entries beyond MAX_USER_NOTIFICATIONS.
 */
export async function pushUserNotification(env, cid, { type = 'system', title = '', body = '', url = '/' }) {
  const cleanCid = String(cid || '').trim();
  if (!cleanCid || !title) return null;
  const safeCid = encodeURIComponent(cleanCid);
  const item = {
    type: String(type || 'system'),
    title: String(title).slice(0, 120),
    body: String(body || '').slice(0, 260),
    url: String(url || '/').slice(0, 260),
    read: false,
    createdAt: Date.now(),
  };
  const res = await fbPost(env, `/meowUserNotifications/${safeCid}`, item).catch(() => null);
  const existing = await fbGet(env, `/meowUserNotifications/${safeCid}`).catch(() => null);
  if (existing && typeof existing === 'object') {
    const entries = Object.entries(existing).sort(
      (a, b) => (Number(b[1]?.createdAt) || 0) - (Number(a[1]?.createdAt) || 0)
    );
    if (entries.length > MAX_USER_NOTIFICATIONS) {
      await Promise.all(
        entries
          .slice(MAX_USER_NOTIFICATIONS)
          .map(([k]) => fbDelete(env, `/meowUserNotifications/${safeCid}/${encodeURIComponent(k)}`).catch(() => {}))
      );
    }
  }
  return res?.name || null;
}

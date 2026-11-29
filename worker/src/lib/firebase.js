/**
 * Firebase Realtime Database REST helpers for Cloudflare Worker.
 */

export function fbUrl(env, path) {
  const qIdx = path.indexOf('?');
  const cleanPath = qIdx >= 0 ? path.slice(0, qIdx) : path;
  const queryStr = qIdx >= 0 ? path.slice(qIdx + 1) : '';
  let base = `${env.FIREBASE_RTDB_URL}${cleanPath}.json`;
  if (queryStr) base += `?${queryStr}`;
  const secret = String(env.FIREBASE_DB_SECRET || '').trim();
  if (!secret) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}auth=${encodeURIComponent(secret)}`;
}

export async function fbGet(env, path) {
  const res = await fetch(fbUrl(env, path));
  if (!res.ok) throw new Error(`Firebase GET ${path}: ${res.status}`);
  return res.json();
}

export async function fbGetWithEtag(env, path) {
  const res = await fetch(fbUrl(env, path), {
    headers: { 'X-Firebase-ETag': 'true' },
  });
  if (!res.ok) throw new Error(`Firebase GET ${path}: ${res.status}`);
  const etag = res.headers.get('ETag') || '';
  const data = await res.json();
  return { data, etag };
}

export async function fbPutIfMatch(env, path, data, etag) {
  const headers = { 'Content-Type': 'application/json' };
  if (etag) headers['If-Match'] = etag;
  const res = await fetch(fbUrl(env, path), {
    method: 'PUT',
    headers,
    body: JSON.stringify(data),
  });
  if (res.status === 412) return { conflict: true };
  if (!res.ok) throw new Error(`Firebase PUT ${path}: ${res.status}`);
  return { conflict: false, data: await res.json() };
}

export async function fbUpdateAtomic(env, path, updater, maxRetries = 4) {
  for (let i = 0; i < maxRetries; i++) {
    const { data, etag } = await fbGetWithEtag(env, path);
    const next = await updater(data);
    if (next && next.__abort) return next;
    const res = await fbPutIfMatch(env, path, next, etag);
    if (!res.conflict) return { ok: true, data: next };
  }
  throw new Error('Hệ thống đang bận, vui lòng thử lại.');
}

export async function fbPut(env, path, data) {
  const res = await fetch(fbUrl(env, path), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Firebase PUT ${path}: ${res.status}`);
  return res.json();
}

export async function fbPatch(env, path, data) {
  const res = await fetch(fbUrl(env, path), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Firebase PATCH ${path}: ${res.status}`);
  return res.json();
}

export async function fbPost(env, path, data) {
  const res = await fetch(fbUrl(env, path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Firebase POST ${path}: ${res.status}`);
  return res.json();
}

export async function fbDelete(env, path) {
  const res = await fetch(fbUrl(env, path), {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Firebase DELETE ${path}: ${res.status}`);
  return res.json();
}

export function getWalletBalance(raw) {
  if (typeof raw === 'number') return raw;
  return Number(raw?.balance ?? raw?.amount ?? 0) || 0;
}

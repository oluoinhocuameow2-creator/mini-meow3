import {
  fbDelete,
  fbGet,
  fbGetWithEtag,
  fbPatch,
  fbPost,
  fbPut,
  fbPutIfMatch,
  fbUpdateAtomic,
  fbUrl,
  getWalletBalance,
} from './lib/firebase.js';
import {
  POINTS_START,
  computeCustomerEligibleAmount,
  isPointEligibleTx,
  syncCustomerPointIndex,
} from './lib/points.js';
import { pushUserNotification } from './lib/notifications.js';
import {
  checkRateLimit,
  getClientIpHash,
  isTurnstileConfigured,
  verifyTurnstileToken,
} from './lib/security.js';

function getAllowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isOriginAllowed(origin, allowed) {
  if (!origin) return false;
  if (allowed.includes(origin)) return true;
  // Allow Cloudflare Pages preview subdomains for this project.
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && u.hostname.endsWith('.oluoinhocuameow.pages.dev')) {
      return true;
    }
  } catch {}
  return false;
}

function getCorsHeaders(request, env) {
  const allowed = getAllowedOrigins(env);
  const origin = request?.headers?.get('Origin') || '';
  let allowOrigin = '*';
  if (allowed.length > 0) {
    allowOrigin = isOriginAllowed(origin, allowed) ? origin : allowed[0];
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Meow-Gate',
    Vary: 'Origin',
  };
}

let currentCorsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Meow-Gate',
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...currentCorsHeaders, ...extraHeaders },
  });
}

async function readBody(request) {
  return request.json().catch(() => ({}));
}

async function withEdgeCache(urlPath, ctx, ttlSec, loader) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = cache ? new Request(`https://edge-cache.local${urlPath}`, { method: 'GET' }) : null;
  if (cache && cacheKey) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const bodyText = await hit.text();
      return new Response(bodyText, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSec}`,
          'X-Cache': 'HIT',
          ...currentCorsHeaders,
        },
      });
    }
  }
  const data = await loader();
  const bodyStr = JSON.stringify(data);
  if (cache && cacheKey) {
    const toStore = new Response(bodyStr, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${ttlSec}`,
      },
    });
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(cache.put(cacheKey, toStore));
    } else {
      await cache.put(cacheKey, toStore).catch(() => {});
    }
  }
  return new Response(bodyStr, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${ttlSec}`,
      'X-Cache': 'MISS',
      ...currentCorsHeaders,
    },
  });
}

function getHmacSecret(env) {
  return String(env.AUTH_SECRET || `${env.ADMIN_PASSWORD || ''}:${env.FIREBASE_DB_SECRET || ''}:meow_hmac_v1`);
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signToken(payload, env) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(getHmacSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const body = toBase64Url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  return `${body}.${toBase64Url(sig)}`;
}

async function verifyToken(token, env) {
  if (!token || !token.includes('.')) return null;
  const [body, sigStr] = token.split('.');
  if (!body || !sigStr) return null;
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(getHmacSecret(env)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify('HMAC', key, fromBase64Url(sigStr), enc.encode(body));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

async function isAuthorized(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  const payload = await verifyToken(token, env);
  return Boolean(payload && payload.role === 'admin');
}

async function resolveEditorActor(request, env) {
  if (await isAuthorized(request, env)) {
    return { isAdmin: true, role: 'admin', editorCid: '', editorName: 'Admin' };
  }
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const payload = await verifyToken(token, env);
  if (!payload || payload.role !== 'customer' || !payload.cid) return null;
  const cid = String(payload.cid);
  const safeCid = encodeURIComponent(cid);
  const [editorRaw, roleRaw] = await Promise.all([
    fbGet(env, `/meowEditors/${safeCid}`).catch(() => null),
    fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null),
  ]);
  const isEditorRole = String(roleRaw?.role || '').toLowerCase() === 'editor';
  if (editorRaw?.active === true || isEditorRole) {
    return {
      isAdmin: false,
      role: 'editor',
      editorCid: cid,
      editorName: String(editorRaw?.name || cid),
    };
  }
  return null;
}

async function canActorManageStory(env, actor, sid) {
  if (!actor) return { ok: false, status: 401, error: 'Unauthorized' };
  if (actor.isAdmin) return { ok: true };
  const safeSid = encodeURIComponent(sid);
  const [sInfo, cInfo] = await Promise.all([
    fbGet(env, `/stories/${safeSid}/info`).catch(() => null),
    fbGet(env, `/storyCatalog/${safeSid}/info`).catch(() => null),
  ]);
  const info = sInfo || cInfo;
  if (!info) return { ok: false, status: 404, error: 'Không tìm thấy truyện.' };
  if (String(info.uploaderId || '') !== actor.editorCid) {
    return { ok: false, status: 403, error: 'Bạn chỉ có quyền sửa truyện và giá của riêng bạn.' };
  }
  return { ok: true, info };
}

async function hashAdminPassword(password, salt, env) {
  const secret = getHmacSecret(env);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${salt}:${password}`));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyAdminPassword(password, env) {
  if (!password) return false;
  const stored = await fbGet(env, '/meowConfig/adminAuth').catch(() => null);
  if (stored?.hash && stored?.salt) {
    const computed = await hashAdminPassword(String(password), String(stored.salt), env);
    if (computed.length !== stored.hash.length) return false;
    let diff = 0;
    for (let i = 0; i < computed.length; i += 1) {
      diff |= computed.charCodeAt(i) ^ stored.hash.charCodeAt(i);
    }
    return diff === 0;
  }
  return Boolean(env.ADMIN_PASSWORD && password === env.ADMIN_PASSWORD);
}

function isValidWebpOrUrl(val) {
  const s = String(val || '').trim();
  if (!s) return true;
  if (s.startsWith('data:image/webp')) return true;
  if (s.startsWith('https://')) return true;
  return false;
}

const R2_FREE_LIMIT_BYTES = 10_000_000_000;
const R2_OVER_QUOTA_MSG =
  'Lưu ảnh này sẽ vượt hạn mức 10 GB miễn phí của R2 và phát sinh phí lưu trữ $0.015 / 1 GB vượt ngưỡng mỗi tháng theo điều khoản Cloudflare. Bỏ qua thông báo nếu bạn xác nhận sẽ tiếp tục.';

function decodeWebpDataUrl(dataUrl) {
  const s = String(dataUrl || '').trim();
  const prefix = 'data:image/webp;base64,';
  if (!s.startsWith(prefix)) return null;
  const b64 = s.slice(prefix.length);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function getR2UsedBytes(bucket) {
  let total = 0;
  let cursor;
  do {
    const listed = await bucket.list(cursor ? { cursor } : undefined);
    for (const obj of listed.objects || []) {
      total += Number(obj.size || 0);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return total;
}

async function getCachedR2UsedBytes(bucket, env) {
  const cached = await fbGet(env, '/meowConfig/r2Usage').catch(() => null);
  const now = Date.now();
  if (cached && typeof cached.bytes === 'number' && now - Number(cached.updatedAt || 0) < 5 * 60 * 1000) {
    return Math.max(0, cached.bytes);
  }
  const total = await getR2UsedBytes(bucket);
  await fbPut(env, '/meowConfig/r2Usage', { bytes: total, updatedAt: now }).catch(() => {});
  return total;
}

function sanitizeR2Part(val, fallback = 'item') {
  const s = String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

function buildR2ObjectKey({ folder, itemId, customerId, room, isAdmin }) {
  const f = String(folder || 'uploads').trim();
  const safeCid = sanitizeR2Part(customerId, 'guest');
  const rand = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (isAdmin) {
    if (f === 'stories' || f === 'covers') {
      const sid = sanitizeR2Part(itemId, `draft_${rand}`);
      return { key: `stories/${sid}/cover.webp`, versioned: true };
    }
    if (f === 'featuredBanner') {
      const bid = sanitizeR2Part(itemId, rand);
      return { key: `featuredBanner/${bid}.webp`, versioned: true };
    }
    if (f === 'miniMeowAdminConfig' || f === 'assets') {
      const aid = sanitizeR2Part(itemId, rand);
      return { key: `miniMeowAdminConfig/assets/${aid}.webp`, versioned: true };
    }
    if (f === 'presets') {
      const pid = sanitizeR2Part(itemId, rand);
      return { key: `presets/${pid}.webp`, versioned: true };
    }
  }

  if (f === 'customers' || f === 'avatars') {
    return { key: `customers/${safeCid}/avatar.webp`, versioned: true };
  }
  if (f === 'miniMeowWebSettings' || f === 'web-bg') {
    return { key: `miniMeowWebSettings/${safeCid}/bg.webp`, versioned: true };
  }
  if (f === 'meowTopupRequests' || f === 'bills') {
    const rid = sanitizeR2Part(itemId, rand);
    return { key: `meowTopupRequests/${safeCid}/${rid}.webp`, versioned: false };
  }
  if (f === 'meowChat' || f === 'chat') {
    const rm = sanitizeR2Part(room, 'general');
    const mid = sanitizeR2Part(itemId, rand);
    return { key: `meowChat/messages/${rm}/${mid}.webp`, versioned: false };
  }

  const safeFolder = sanitizeR2Part(f, 'uploads');
  const safeItem = sanitizeR2Part(itemId, rand);
  return { key: `${safeFolder}/${safeItem}.webp`, versioned: false };
}

const DEFAULT_SITE_LOGO_URL =
  'https://oluoinhocuameow.pages.dev/default-rimuru.webp';
const DELETED_ACCOUNT_RETENTION_MS = 120 * 24 * 60 * 60 * 1000;

async function purgeSiteIconCache() {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  await Promise.all([
    cache.delete(new Request('https://edge-cache.local/api/public/site-icon-v1', { method: 'GET' })).catch(() => {}),
    cache.delete(new Request('https://edge-cache.local/api/public/site-icon-v1?type=login', { method: 'GET' })).catch(() => {}),
    cache.delete(new Request('https://edge-cache.local/api/public/site-icon-v1?type=app', { method: 'GET' })).catch(() => {}),
  ]);
}

async function purgeExpiredDeletedAccounts(env) {
  const raw = await fbGet(env, '/meowDeletedAccounts').catch(() => null);
  if (!raw || typeof raw !== 'object') return 0;
  const now = Date.now();
  const expiredKeys = Object.entries(raw)
    .filter(([, v]) => {
      const exp = Number(v?.expiresAt || 0);
      return exp > 0 && exp <= now;
    })
    .map(([k]) => k);
  if (expiredKeys.length === 0) return 0;
  await Promise.all(
    expiredKeys.map((k) => fbDelete(env, `/meowDeletedAccounts/${encodeURIComponent(k)}`).catch(() => {}))
  );
  return expiredKeys.length;
}

async function purgeHomeCache() {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  await Promise.all([
    cache.delete(new Request('https://edge-cache.local/api/public/home', { method: 'GET' })).catch(() => {}),
    cache.delete(new Request('https://edge-cache.local/api/public/home/v2', { method: 'GET' })).catch(() => {}),
    cache.delete(new Request('https://edge-cache.local/api/public/home/v3', { method: 'GET' })).catch(() => {}),
  ]);
}

function parseChapterPrice(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^0-9,.-]/g, '')
    .replace(/\.(?=\d{3}(?:\D|$))/g, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function extractChapterPrice(ch) {
  if (!ch || typeof ch !== 'object') return 0;
  return parseChapterPrice(
    ch.price ?? ch.chapterPrice ?? ch.cost ?? ch.coinPrice ?? ch.vipPrice ?? ch.unlockPrice ?? 0
  );
}

function extractChapterRequiredPoints(ch) {
  if (!ch || typeof ch !== 'object') return 0;
  return Math.max(0, Math.floor(Number(ch.requiredPoints || ch.pointsRequired || ch.points || 0) || 0));
}

function extractChapterVip(ch, price = extractChapterPrice(ch), reqPts = extractChapterRequiredPoints(ch)) {
  if (!ch || typeof ch !== 'object') return false;
  const rawVip = ch.vip ?? ch.isVip ?? ch.isVIP ?? ch.paid;
  const boolVip = rawVip === true || String(rawVip).toLowerCase() === 'true' || rawVip === 1;
  return Boolean(boolVip || price > 0 || reqPts > 0);
}

async function purgeCommentsCache() {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  await Promise.all([
    cache.delete(new Request('https://edge-cache.local/api/public/recent-comments', { method: 'GET' })).catch(() => {}),
    cache.delete(new Request('https://edge-cache.local/api/public/recent-comments/v2', { method: 'GET' })).catch(() => {}),
  ]);
}

async function purgeRankingCache() {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  await Promise.all([
    cache.delete(new Request('https://edge-cache.local/api/public/ranking', { method: 'GET' })).catch(() => {}),
    cache.delete(new Request('https://edge-cache.local/api/public/ranking/v2', { method: 'GET' })).catch(() => {}),
  ]);
}

function meowSafeKey(v) {
  return encodeURIComponent(String(v || '')).replace(/[.#$\[\]/]/g, '_');
}

function normalizeParaThreadKey(rawKey) {
  const s = String(rawKey || '').trim();
  if (!s || s === 'chapter') return 'chapter';
  const m = s.match(/^paragraph[:_-]?(\d+)$/i);
  return m ? m[1] : s;
}

function safeDecode(v) {
  try {
    return decodeURIComponent(String(v || ''));
  } catch {
    return String(v || '');
  }
}

function meowNameKey(name) {
  const norm = String(name || '')
    .trim()
    .normalize('NFKC')
    .toLocaleLowerCase('vi')
    .replace(/\s+/g, ' ');
  return Array.from(new TextEncoder().encode(norm), (b) => b.toString(16).padStart(2, '0')).join('');
}

function meowRoomSlug(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 48);
}

async function resolveCustomerId(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { error: 'Vui lòng đăng nhập tài khoản khách.', status: 401 };
  }
  const payload = await verifyToken(token, env);
  if (!payload || payload.role !== 'customer' || !payload.cid) {
    return { error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.', status: 401 };
  }
  return { cid: String(payload.cid) };
}

async function resolveCidValue(request, env) {
  const res = await resolveCustomerId(request, env);
  return res?.cid ? String(res.cid) : '';
}

function normalizeEmail(raw) {
  const parts = String(raw || '').trim().toLowerCase().split('@');
  if (parts.length !== 2) return String(raw || '').trim().toLowerCase();
  let [local, domain] = parts;
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  }
  return `${local}@${domain}`;
}

function emailKey(raw) {
  return encodeURIComponent(normalizeEmail(raw)).replace(/\./g, '%2E');
}

async function requireHumanProof(request, env, turnstileToken = '') {
  if (!isTurnstileConfigured(env)) return { ok: true };
  if (turnstileToken) {
    return verifyTurnstileToken(turnstileToken, request, env);
  }
  const gateToken = (request.headers.get('X-Meow-Gate') || '').trim();
  if (gateToken) {
    const payload = await verifyToken(gateToken, env);
    if (payload && payload.role === 'human_gate') {
      const currentIpHash = await getClientIpHash(request);
      if (!payload.ipHash || payload.ipHash === currentIpHash) {
        return { ok: true };
      }
    }
  }
  return { ok: false, error: 'Phiên xác minh chống bot đã hết hạn, vui lòng tải lại hoặc xác nhận lại.' };
}

function rateLimitResponse(retryAfter = 60, message = 'Bạn thao tác hơi nhanh, vui lòng đợi một lát rồi thử lại.') {
  return json({ error: message, retryAfter }, 429, { 'Retry-After': String(retryAfter) });
}

function getVnDateParts() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  const dayOfWeek = now.getUTCDay();
  const slot = dayOfWeek === 0 ? 7 : dayOfWeek;
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() - (slot - 1));
  const weekKey = `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(monday.getUTCDate()).padStart(2, '0')}`;
  return { today, slot, weekKey };
}

export default {
  async fetch(request, env, ctx) {
    currentCorsHeaders = getCorsHeaders(request, env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: currentCorsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/health') {
        return json({ ok: true, time: Date.now() });
      }

      if (path === '/api/security/config' && request.method === 'GET') {
        const enabled = isTurnstileConfigured(env);
        return json({
          ok: true,
          turnstileEnabled: enabled,
          siteKey: enabled ? String(env.TURNSTILE_SITE_KEY || '').trim() : '',
        });
      }

      if (path === '/api/security/verify-gate' && request.method === 'POST') {
        const rl = await checkRateLimit(request, env, 'security_gate', 15, 60);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfter);
        const body = await readBody(request);
        const check = await verifyTurnstileToken(body.turnstileToken, request, env);
        if (!check.ok) return json({ error: check.error }, 403);
        const ipHash = await getClientIpHash(request);
        const gateToken = await signToken(
          { role: 'human_gate', ipHash, exp: Date.now() + 12 * 3600 * 1000 },
          env
        );
        return json({ ok: true, gateToken });
      }

      if (path === '/api/admin/login' && request.method === 'POST') {
        const rl = await checkRateLimit(request, env, 'admin_login', 6, 60);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Thử sai quá nhiều lần, vui lòng đợi 1 phút rồi thử lại.');
        }
        const body = await request.json().catch(() => ({}));
        const ok = await verifyAdminPassword(body.password, env);
        if (!ok) {
          return json({ error: 'Sai mật khẩu quản trị' }, 401);
        }
        const token = await signToken({ role: 'admin', exp: Date.now() + 12 * 3600 * 1000 }, env);
        return json({ ok: true, token });
      }

      if (path === '/api/admin/change-password' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { currentPassword, newPassword } = await request.json().catch(() => ({}));
        if (!newPassword || String(newPassword).length < 6) {
          return json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' }, 400);
        }
        const ok = await verifyAdminPassword(currentPassword, env);
        if (!ok) return json({ error: 'Mật khẩu hiện tại không đúng.' }, 401);
        const salt = crypto.randomUUID();
        const hash = await hashAdminPassword(String(newPassword), salt, env);
        await fbPut(env, '/meowConfig/adminAuth', { hash, salt, updatedAt: Date.now() });
        return json({ ok: true });
      }

      if (path === '/api/auth/login' && request.method === 'POST') {
        const rl = await checkRateLimit(request, env, 'auth_login', 10, 60);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Đăng nhập quá nhanh, vui lòng đợi một lát rồi thử lại.');
        }
        const body = await request.json().catch(() => ({}));
        const tsCheck = await verifyTurnstileToken(body.turnstileToken, request, env);
        if (!tsCheck.ok) return json({ error: tsCheck.error }, 403);
        const { identity, customerId } = body;
        let cid = String(customerId || '').trim();
        const iden = String(identity || '').trim().toLowerCase();

        if (!cid && iden.includes('@')) {
          const idxData = await fbGet(env, `/customerEmailIndex/${emailKey(iden)}`).catch(() => null);
          if (idxData?.id) cid = String(idxData.id);
        }
        if (!cid) return json({ error: 'Vui lòng nhập ID khách.' }, 400);
        if (!iden) {
          return json({ error: 'Vui lòng nhập Tên hiển thị hoặc Gmail đã đăng ký để xác minh.' }, 400);
        }

        const data = await fbGet(env, `/customers/${encodeURIComponent(cid)}`);
        if (!data) return json({ error: 'Không tìm thấy ID khách này.' }, 404);

        const name = String(data.name || data.displayName || '').trim().toLowerCase();
        const rawMail = String(data.mail || data.email || '').trim().toLowerCase();
        const normIden = iden.includes('@') ? normalizeEmail(iden) : iden;
        const normMail = rawMail ? normalizeEmail(rawMail) : '';
        if (iden !== name && iden !== rawMail && (!normMail || normIden !== normMail)) {
          return json({ error: 'Tên hoặc Gmail không khớp với ID khách.' }, 401);
        }

        const realId = String(data.id || cid);
        const token = await signToken(
          { role: 'customer', cid: realId, exp: Date.now() + 30 * 24 * 3600 * 1000 },
          env
        );
        return json({
          ok: true,
          token,
          customer: {
            id: realId,
            name: data.name || data.displayName || realId,
            mail: data.mail || data.email || '',
            profileAvatar: data.profileAvatar || '',
            point: Number(data.point) || 0,
            createdAt: Number(data.createdAt) || 0,
            authProvider: data.authProvider || '',
          },
        });
      }

      if (path === '/api/auth/register' && request.method === 'POST') {
        const rl = await checkRateLimit(request, env, 'auth_register', 4, 600);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Bạn tạo tài khoản quá nhiều lần, vui lòng đợi ít phút rồi thử lại.');
        }
        const body = await request.json().catch(() => ({}));
        const tsCheck = await verifyTurnstileToken(body.turnstileToken, request, env);
        if (!tsCheck.ok) return json({ error: tsCheck.error }, 403);
        const { name, id, mail, profileAvatar } = body;
        const cid = String(id || '').trim();
        const cname = String(name || '').trim().slice(0, 45);
        const cleanMail = String(mail || '').trim().toLowerCase();
        const cleanAvatar = String(profileAvatar || '').trim();
        if (cname.length < 2) return json({ error: 'Tên hiển thị phải từ 2 ký tự trở lên.' }, 400);
        if (
          cid.length < 8 ||
          !/[A-Z]/.test(cid) ||
          !/[a-z]/.test(cid) ||
          !/[0-9]/.test(cid) ||
          !/[^A-Za-z0-9]/.test(cid) ||
          /[.#$/\[\]\s]/.test(cid)
        ) {
          return json(
            {
              error:
                'ID tối thiểu 8 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt (vd @, !); không dùng dấu cách hoặc . # $ / [ ].',
            },
            400
          );
        }
        if (cleanAvatar && !isValidWebpOrUrl(cleanAvatar)) {
          return json({ error: 'Ảnh đại diện phải ở định dạng WebP hoặc HTTPS hợp lệ.' }, 400);
        }

        const [existing, customersMap] = await Promise.all([
          fbGet(env, `/customers/${encodeURIComponent(cid)}`).catch(() => null),
          fbGet(env, '/customers').catch(() => ({})),
        ]);
        if (existing) return json({ error: 'ID này đã tồn tại, vui lòng chọn ID khác.' }, 400);

        const normCname = cname.normalize('NFKC').toLocaleLowerCase('vi').replace(/\s+/g, ' ');
        const duplicateName = Object.values(customersMap || {}).some((rec) => {
          if (!rec || typeof rec !== 'object') return false;
          const oldN = String(rec.displayName || rec.name || rec.customerName || rec.tenKhach || '')
            .trim()
            .normalize('NFKC')
            .toLocaleLowerCase('vi')
            .replace(/\s+/g, ' ');
          return oldN === normCname;
        });
        if (duplicateName) {
          return json({ error: 'Tên hiển thị này đã được sử dụng, vui lòng chọn tên khác.' }, 400);
        }

        const nKey = meowNameKey(cname);
        const payload = {
          id: cid,
          name: cname,
          displayName: cname,
          mail: cleanMail,
          email: cleanMail,
          profileAvatar: cleanAvatar,
          avatarEmoji: '🐱',
          registeredFrom: 'MiniMeow',
          authProvider: 'password',
          point: 0,
          createdAt: Date.now(),
        };
        const regOps = [
          fbPut(env, `/customers/${encodeURIComponent(cid)}`, payload),
          fbPut(env, `/customerNameIndex/${nKey}`, { id: cid, displayName: cname, createdAt: Date.now() }).catch(() => {}),
        ];
        if (cleanMail && cleanMail.includes('@')) {
          regOps.push(
            fbPut(env, `/customerEmailIndex/${emailKey(cleanMail)}`, {
              id: cid,
              email: cleanMail,
              updatedAt: Date.now(),
            })
          );
        }
        await Promise.all(regOps);
        const token = await signToken(
          { role: 'customer', cid, exp: Date.now() + 30 * 24 * 3600 * 1000 },
          env
        );
        return json({
          ok: true,
          token,
          customer: payload,
        });
      }

      if (path === '/api/auth/google' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const idToken = String(body.idToken || '').trim();
        if (!idToken) return json({ error: 'Thiếu mã xác thực Google (idToken).' }, 401);

        const apiKey = String(env.FIREBASE_WEB_API_KEY || 'AIzaSyCMUFJMj74GHONpCj3thoTIc2TfZyc91b8').trim();
        const verifyRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          }
        );
        const verifyData = await verifyRes.json().catch(() => ({}));
        const gUser = Array.isArray(verifyData?.users) ? verifyData.users[0] : null;
        if (!verifyRes.ok || !gUser?.localId) {
          return json({ error: 'Mã xác thực Google không hợp lệ hoặc đã hết hạn.' }, 401);
        }

        const uid = String(gUser.localId || '');
        const cleanEmail = String(gUser.email || '').trim().toLowerCase();
        const displayName = String(gUser.displayName || body.displayName || '');
        const photoURL = String(gUser.photoUrl || body.photoURL || '');
        const uidKey = encodeURIComponent(uid).replace(/\./g, '%2E');
        const mailIdxKey = cleanEmail ? emailKey(cleanEmail) : '';
        if (!uidKey && !mailIdxKey) return json({ error: 'Thiếu thông tin tài khoản Google.' }, 400);

        let foundId = '';
        if (uidKey) {
          const uidRes = await fbGet(env, `/customerGoogleUidIndex/${uidKey}`).catch(() => null);
          if (uidRes?.id) foundId = String(uidRes.id);
        }
        if (!foundId && mailIdxKey) {
          const mRes = await fbGet(env, `/customerEmailIndex/${mailIdxKey}`).catch(() => null);
          if (mRes?.id) foundId = String(mRes.id);
        }

        let userData = foundId ? await fbGet(env, `/customers/${encodeURIComponent(foundId)}`).catch(() => null) : null;
        if (!userData && cleanEmail) {
          const allCust = await fbGet(env, '/customers').catch(() => ({}));
          const normTargetMail = normalizeEmail(cleanEmail);
          for (const [k, v] of Object.entries(allCust || {})) {
            if (!v || typeof v !== 'object') continue;
            const otherMail = String(v.email || v.mail || v.gmail || '').trim().toLowerCase();
            if (otherMail && (otherMail === cleanEmail || normalizeEmail(otherMail) === normTargetMail)) {
              foundId = String(k);
              userData = v;
              break;
            }
          }
        }

        if (userData && foundId) {
          await Promise.all([
            uidKey
              ? fbPut(env, `/customerGoogleUidIndex/${uidKey}`, { id: foundId, updatedAt: Date.now() }).catch(() => {})
              : Promise.resolve(),
            mailIdxKey
              ? fbPut(env, `/customerEmailIndex/${mailIdxKey}`, {
                  id: foundId,
                  email: cleanEmail,
                  updatedAt: Date.now(),
                }).catch(() => {})
              : Promise.resolve(),
          ]);
        }

        if (!userData) {
          foundId = `Meow${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
          const name = String(displayName || cleanEmail.split('@')[0] || 'Meow').trim().slice(0, 45);
          userData = {
            id: foundId,
            name,
            displayName: name,
            email: cleanEmail,
            mail: cleanEmail,
            profileAvatar: String(photoURL || ''),
            createdAt: Date.now(),
            registeredFrom: 'MiniMeow-Google',
            authProvider: 'google',
            googleUid: String(uid || ''),
            point: 0,
          };
          await Promise.all([
            fbPut(env, `/customers/${encodeURIComponent(foundId)}`, userData),
            mailIdxKey
              ? fbPut(env, `/customerEmailIndex/${mailIdxKey}`, { id: foundId, email: cleanEmail, updatedAt: Date.now() })
              : Promise.resolve(),
            uidKey
              ? fbPut(env, `/customerGoogleUidIndex/${uidKey}`, { id: foundId, updatedAt: Date.now() })
              : Promise.resolve(),
          ]);
        }

        const token = await signToken(
          { role: 'customer', cid: foundId, exp: Date.now() + 30 * 24 * 3600 * 1000 },
          env
        );
        return json({
          ok: true,
          token,
          customer: {
            id: foundId,
            name: userData.name || userData.displayName || foundId,
            mail: userData.email || userData.mail || cleanEmail,
            profileAvatar: userData.profileAvatar || String(photoURL || ''),
            point: Number(userData.point) || 0,
            createdAt: Number(userData.createdAt) || Date.now(),
            authProvider: 'google',
          },
        });
      }

      if (path === '/api/customer/update-profile' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const { name, profileAvatar } = body;

        const safeCid = encodeURIComponent(cid);
        const existing = await fbGet(env, `/customers/${safeCid}`);
        if (!existing) return json({ error: 'Không tìm thấy tài khoản khách.' }, 404);

        const patch = { updatedAt: Date.now() };
        if (typeof name === 'string') {
          const cleanName = name.trim().slice(0, 45);
          if (cleanName.length < 2) return json({ error: 'Tên phải từ 2 đến 45 ký tự.' }, 400);
          patch.name = cleanName;
          patch.displayName = cleanName;
        }
        if (typeof profileAvatar === 'string') {
          const av = profileAvatar.trim();
          if (!isValidWebpOrUrl(av)) {
            return json({ error: 'Ảnh tải lên phải ở định dạng WebP.' }, 400);
          }
          patch.profileAvatar = av;
        }

        await fbPatch(env, `/customers/${safeCid}`, patch);
        const pointPatch = {};
        if (patch.name) pointPatch.name = patch.name;
        if (typeof patch.profileAvatar === 'string') pointPatch.avatar = patch.profileAvatar;
        if (Object.keys(pointPatch).length > 0) {
          fbGet(env, `/meowPointsIndex/${safeCid}`)
            .then((idxEntry) => {
              if (idxEntry && typeof idxEntry === 'object') {
                return Promise.all([
                  fbPatch(env, `/meowPointsIndex/${safeCid}`, pointPatch).catch(() => {}),
                  purgeRankingCache().catch(() => {}),
                ]);
              }
              return null;
            })
            .catch(() => {});
        }
        return json({ ok: true, profile: { ...existing, ...patch } });
      }

      if (path === '/api/customer/delete-account' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const confirmRaw = String(body.confirmText || '').trim().toUpperCase();
        if (confirmRaw !== 'XÓA TÀI KHOẢN' && confirmRaw !== 'XOA TAI KHOAN') {
          return json({ error: 'Vui lòng nhập chính xác "XÓA TÀI KHOẢN" để xác nhận.' }, 400);
        }

        const safeCid = encodeURIComponent(cid);
        const settingsKey = encodeURIComponent(cid).replace(/\./g, '%2E');
        const existing = await fbGet(env, `/customers/${safeCid}`).catch(() => null);
        if (!existing || typeof existing !== 'object') {
          return json({ error: 'Không tìm thấy tài khoản.' }, 404);
        }

        const [
          walletSnap,
          txSnap,
          purSnap,
          followSnap,
          histSnap,
          checkinSnap,
          vipSnap,
          webSetSnap,
          usersSnap,
          chatRoleSnap,
          editorSnap,
          pointsSnap,
          notifSnap,
          voucherHistAll,
          topupsAll,
          reactionsAll,
        ] = await Promise.all([
          fbGet(env, `/meowWallet/${safeCid}`).catch(() => null),
          fbGet(env, `/meowWalletTransactions/${safeCid}`).catch(() => null),
          fbGet(env, `/meowPurchases/${safeCid}`).catch(() => null),
          fbGet(env, `/meowFollows/${safeCid}`).catch(() => null),
          fbGet(env, `/meowReadingHistory/${safeCid}`).catch(() => null),
          fbGet(env, `/meowDailyCheckin/${safeCid}`).catch(() => null),
          fbGet(env, `/meowVipPointGrants/${safeCid}`).catch(() => null),
          fbGet(env, `/miniMeowWebSettings/${settingsKey}`).catch(() => null),
          fbGet(env, `/users/${safeCid}`).catch(() => null),
          fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null),
          fbGet(env, `/meowEditors/${safeCid}`).catch(() => null),
          fbGet(env, `/meowPointsIndex/${safeCid}`).catch(() => null),
          fbGet(env, `/meowUserNotifications/${safeCid}`).catch(() => null),
          fbGet(env, '/meowVoucherHistory').catch(() => ({})),
          fbGet(env, '/meowTopupRequests').catch(() => ({})),
          fbGet(env, '/meowStoryReactions').catch(() => ({})),
        ]);

        const matchedVouchers = {};
        Object.entries(voucherHistAll || {}).forEach(([k, v]) => {
          if (v && String(v.customerId || '') === cid) matchedVouchers[k] = v;
        });
        const matchedTopups = {};
        Object.entries(topupsAll || {}).forEach(([k, v]) => {
          if (v && String(v.customerId || '') === cid) matchedTopups[k] = v;
        });
        const matchedReactions = {};
        Object.entries(reactionsAll || {}).forEach(([sid, map]) => {
          if (map && typeof map === 'object' && (map[cid] || map[safeCid])) {
            matchedReactions[sid] = map[cid] || map[safeCid];
          }
        });

        const now = Date.now();
        const archiveKey = `${now}_${meowSafeKey(cid)}`;
        const mail = String(existing.email || existing.mail || existing.gmail || '').trim().toLowerCase();
        const nameVal = String(existing.displayName || existing.name || '').trim();
        const gUid = String(existing.googleUid || '').trim();

        await fbPut(env, `/meowDeletedAccounts/${encodeURIComponent(archiveKey)}`, {
          archiveId: archiveKey,
          customerId: cid,
          name: nameVal || cid,
          email: mail,
          deletedAt: now,
          expiresAt: now + DELETED_ACCOUNT_RETENTION_MS,
          retentionDays: 120,
          snapshot: {
            customer: existing,
            wallet: walletSnap,
            walletTransactions: txSnap,
            purchases: purSnap,
            follows: followSnap,
            readingHistory: histSnap,
            dailyCheckin: checkinSnap,
            vipPointGrants: vipSnap,
            webSettings: webSetSnap,
            miniGames: usersSnap,
            chatRole: chatRoleSnap,
            editor: editorSnap,
            pointsIndex: pointsSnap,
            notifications: notifSnap,
            voucherHistory: matchedVouchers,
            topupRequests: matchedTopups,
            storyReactions: matchedReactions,
          },
        });

        const deleteOps = [
          fbDelete(env, `/customers/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowWallet/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowWalletTransactions/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowPurchases/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowFollows/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowReadingHistory/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowDailyCheckin/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowVipPointGrants/${safeCid}`).catch(() => {}),
          fbDelete(env, `/miniMeowWebSettings/${settingsKey}`).catch(() => {}),
          fbDelete(env, `/users/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowChat/roles/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowEditors/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowPointsIndex/${safeCid}`).catch(() => {}),
          fbDelete(env, `/meowUserNotifications/${safeCid}`).catch(() => {}),
        ];
        if (nameVal) {
          deleteOps.push(fbDelete(env, `/customerNameIndex/${meowNameKey(nameVal)}`).catch(() => {}));
        }
        if (mail) {
          deleteOps.push(fbDelete(env, `/customerEmailIndex/${emailKey(mail)}`).catch(() => {}));
        }
        if (gUid) {
          deleteOps.push(fbDelete(env, `/customerGoogleUidIndex/${meowSafeKey(gUid)}`).catch(() => {}));
        }
        Object.keys(matchedVouchers).forEach((k) => {
          deleteOps.push(fbDelete(env, `/meowVoucherHistory/${encodeURIComponent(k)}`).catch(() => {}));
        });
        Object.keys(matchedTopups).forEach((k) => {
          deleteOps.push(fbDelete(env, `/meowTopupRequests/${encodeURIComponent(k)}`).catch(() => {}));
        });
        Object.entries(reactionsAll || {}).forEach(([sid, map]) => {
          if (!map || typeof map !== 'object') return;
          if (map[cid]) {
            deleteOps.push(fbDelete(env, `/meowStoryReactions/${encodeURIComponent(sid)}/${encodeURIComponent(cid)}`).catch(() => {}));
          }
          if (safeCid !== cid && map[safeCid]) {
            deleteOps.push(fbDelete(env, `/meowStoryReactions/${encodeURIComponent(sid)}/${encodeURIComponent(safeCid)}`).catch(() => {}));
          }
        });

        await Promise.all(deleteOps);
        await Promise.all([purgeHomeCache().catch(() => {}), purgeRankingCache().catch(() => {})]);
        ctx.waitUntil(purgeExpiredDeletedAccounts(env).catch(() => {}));

        return json({
          ok: true,
          archivedUntil: now + DELETED_ACCOUNT_RETENTION_MS,
          retentionDays: 120,
        });
      }

      if (path === '/api/customer/change-identity' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const oldId = authRes.cid;
        const safeOldId = encodeURIComponent(oldId);

        const [oldRecord, allCustomers] = await Promise.all([
          fbGet(env, `/customers/${safeOldId}`).catch(() => null),
          fbGet(env, '/customers').catch(() => ({})),
        ]);
        if (!oldRecord) return json({ error: 'Không tìm thấy tài khoản hiện tại.' }, 404);

        const oldName = String(oldRecord.displayName || oldRecord.name || '').trim();
        const oldMail = String(oldRecord.email || oldRecord.mail || oldRecord.gmail || '').trim().toLowerCase();
        const isGoogle =
          String(oldRecord.authProvider || '').toLowerCase() === 'google' ||
          Boolean(oldRecord.googleUid) ||
          String(oldRecord.registeredFrom || '').toLowerCase().includes('google');

        const newName = String(body.newName ?? oldName).trim().slice(0, 45);
        const requestedId = isGoogle ? oldId : String(body.newId ?? oldId).trim();
        const enteredMail = isGoogle ? '' : String(body.newMail || '').trim().toLowerCase();
        const newMail = isGoogle ? oldMail : oldMail || enteredMail;
        const newId = requestedId || oldId;

        if (newName.length < 2) return json({ error: 'Tên hiển thị phải từ 2 đến 45 ký tự.' }, 400);
        if (isGoogle && (newId !== oldId || (enteredMail && enteredMail !== oldMail))) {
          return json({ error: 'Tài khoản Google chỉ được đổi tên hiển thị; ID và Gmail được giữ cố định.' }, 400);
        }
        if (oldMail && newId !== oldId) {
          return json({ error: 'Tài khoản đã liên kết Gmail nên không thể đổi ID.' }, 400);
        }
        if (oldMail && enteredMail && enteredMail !== oldMail) {
          return json({ error: 'Gmail đã liên kết không thể thay đổi.' }, 400);
        }
        if (newId !== oldId && (newId.length < 4 || newId.length > 60 || /[.#$/\[\]\s]/.test(newId))) {
          return json({ error: 'ID mới cần từ 4–60 ký tự và không chứa dấu cách hoặc . # $ / [ ].' }, 400);
        }
        if (!oldMail && enteredMail && !/^[a-z0-9._%+-]+@gmail\.com$/i.test(enteredMail)) {
          return json({ error: 'Gmail chưa đúng định dạng (@gmail.com).' }, 400);
        }

        const normOldName = oldName.normalize('NFKC').toLocaleLowerCase('vi').replace(/\s+/g, ' ');
        const normNewName = newName.normalize('NFKC').toLocaleLowerCase('vi').replace(/\s+/g, ' ');
        const normNewMail = newMail ? normalizeEmail(newMail) : '';
        const shouldCheckMailDup = Boolean(!oldMail && newMail);
        for (const [k, v] of Object.entries(allCustomers || {})) {
          if (String(k) === oldId || !v || typeof v !== 'object') continue;
          if (newId !== oldId && String(k) === newId) {
            return json({ error: 'ID mới đã có người sử dụng.' }, 400);
          }
          if (normNewName !== normOldName) {
            const otherName = String(v.displayName || v.name || v.customerName || v.tenKhach || '')
              .trim()
              .normalize('NFKC')
              .toLocaleLowerCase('vi')
              .replace(/\s+/g, ' ');
            if (otherName === normNewName) {
              return json({ error: 'Tên hiển thị này đã được tài khoản khác sử dụng.' }, 400);
            }
          }
          if (shouldCheckMailDup) {
            const otherMail = String(v.email || v.mail || v.gmail || '').trim().toLowerCase();
            if (otherMail && (otherMail === newMail || normalizeEmail(otherMail) === normNewMail)) {
              return json({ error: 'Gmail này đã được tài khoản khác sử dụng.' }, 400);
            }
          }
        }

        if (newId !== oldId) {
          const destExists = await fbGet(env, `/customers/${encodeURIComponent(newId)}`).catch(() => null);
          if (destExists) return json({ error: 'ID mới đã có người sử dụng.' }, 400);
        }

        const safeNewId = encodeURIComponent(newId);
        const now = Date.now();
        const nextRecord = {
          ...oldRecord,
          id: newId,
          customerId: newId,
          name: newName,
          displayName: newName,
          updatedAt: now,
        };
        if (!oldMail && newMail) {
          nextRecord.email = newMail;
          nextRecord.mail = newMail;
          nextRecord.gmail = newMail;
        }

        const ops = [];
        const oldNKey = meowNameKey(oldName);
        const newNKey = meowNameKey(newName);
        if (oldName && oldNKey !== newNKey) {
          ops.push(fbDelete(env, `/customerNameIndex/${oldNKey}`).catch(() => {}));
        }
        ops.push(
          fbPut(env, `/customerNameIndex/${newNKey}`, { id: newId, displayName: newName, updatedAt: now }).catch(() => {})
        );
        if (newMail) {
          ops.push(
            fbPut(env, `/customerEmailIndex/${emailKey(newMail)}`, {
              id: newId,
              email: normNewMail || newMail,
              updatedAt: now,
            }).catch(() => {})
          );
        }

        if (newId !== oldId) {
          ops.push(fbPut(env, `/customers/${safeNewId}`, nextRecord));
          ops.push(fbDelete(env, `/customers/${safeOldId}`));

          const [oldWallet, newWallet] = await Promise.all([
            fbGet(env, `/meowWallet/${safeOldId}`).catch(() => null),
            fbGet(env, `/meowWallet/${safeNewId}`).catch(() => null),
          ]);
          const oBal = Number(oldWallet && typeof oldWallet === 'object' ? oldWallet.balance : oldWallet);
          const nBal = Number(newWallet && typeof newWallet === 'object' ? newWallet.balance : newWallet);
          const validBals = [oBal, nBal].filter((x) => Number.isFinite(x) && x >= 0);
          const mergedWallet = {
            ...(typeof newWallet === 'object' && newWallet ? newWallet : {}),
            ...(typeof oldWallet === 'object' && oldWallet ? oldWallet : {}),
            balance: validBals.length ? Math.max(...validBals) : 0,
            updatedAt: now,
          };
          ops.push(fbPut(env, `/meowWallet/${safeNewId}`, mergedWallet));
          ops.push(fbDelete(env, `/meowWallet/${safeOldId}`).catch(() => {}));

          const moveNode = async (fromPath, toPath) => {
            const val = await fbGet(env, fromPath).catch(() => null);
            if (val !== null && val !== undefined) {
              await fbPut(env, toPath, val);
              await fbDelete(env, fromPath).catch(() => {});
            }
          };

          const settingsOldKey = encodeURIComponent(oldId).replace(/\./g, '%2E');
          const settingsNewKey = encodeURIComponent(newId).replace(/\./g, '%2E');

          await Promise.all([
            moveNode(`/meowPurchases/${safeOldId}`, `/meowPurchases/${safeNewId}`),
            moveNode(`/meowFollows/${safeOldId}`, `/meowFollows/${safeNewId}`),
            moveNode(`/meowReadingHistory/${safeOldId}`, `/meowReadingHistory/${safeNewId}`),
            moveNode(`/meowDailyCheckin/${safeOldId}`, `/meowDailyCheckin/${safeNewId}`),
            moveNode(`/meowVipPointGrants/${safeOldId}`, `/meowVipPointGrants/${safeNewId}`),
            moveNode(`/meowWalletTransactions/${safeOldId}`, `/meowWalletTransactions/${safeNewId}`),
            moveNode(`/miniMeowWebSettings/${settingsOldKey}`, `/miniMeowWebSettings/${settingsNewKey}`),
            moveNode(`/users/${safeOldId}`, `/users/${safeNewId}`),
            moveNode(`/meowChat/roles/${safeOldId}`, `/meowChat/roles/${safeNewId}`),
            moveNode(`/meowEditors/${safeOldId}`, `/meowEditors/${safeNewId}`),
            moveNode(`/meowPointsIndex/${safeOldId}`, `/meowPointsIndex/${safeNewId}`),
            moveNode(`/meowUserNotifications/${safeOldId}`, `/meowUserNotifications/${safeNewId}`),
          ]);

          const [voucherHist, topups, reactionsAll, rolesNew] = await Promise.all([
            fbGet(env, '/meowVoucherHistory').catch(() => ({})),
            fbGet(env, '/meowTopupRequests').catch(() => ({})),
            fbGet(env, '/meowStoryReactions').catch(() => ({})),
            fbGet(env, `/meowEditors/${safeNewId}`).catch(() => null),
          ]);
          if (rolesNew && typeof rolesNew === 'object') {
            ops.push(fbPatch(env, `/meowEditors/${safeNewId}`, { id: newId, name: newName }).catch(() => {}));
          }
          Object.entries(voucherHist || {}).forEach(([k, v]) => {
            if (v && String(v.customerId || '') === oldId) {
              ops.push(fbPatch(env, `/meowVoucherHistory/${encodeURIComponent(k)}`, { customerId: newId, name: newName }).catch(() => {}));
            }
          });
          Object.entries(topups || {}).forEach(([k, v]) => {
            if (v && String(v.customerId || '') === oldId) {
              ops.push(fbPatch(env, `/meowTopupRequests/${encodeURIComponent(k)}`, { customerId: newId, name: newName }).catch(() => {}));
            }
          });
          Object.entries(reactionsAll || {}).forEach(([sid, map]) => {
            if (!map || typeof map !== 'object') return;
            const entry = map[oldId] || map[safeOldId];
            if (entry) {
              const oldKey = map[oldId] ? oldId : safeOldId;
              ops.push(
                fbPut(env, `/meowStoryReactions/${encodeURIComponent(sid)}/${safeNewId}`, {
                  ...(typeof entry === 'object' ? entry : { emoji: entry }),
                  uid: newId,
                  name: newName,
                  updatedAt: now,
                }).catch(() => {})
              );
              ops.push(fbDelete(env, `/meowStoryReactions/${encodeURIComponent(sid)}/${encodeURIComponent(oldKey)}`).catch(() => {}));
            }
          });
        } else {
          ops.push(fbPut(env, `/customers/${safeOldId}`, nextRecord));
        }

        if (newId !== oldId || newName !== oldName) {
          const [storyComments, readerComm, chatAll] = await Promise.all([
            fbGet(env, '/meowStoryComments').catch(() => ({})),
            fbGet(env, '/readerCommunity').catch(() => ({})),
            fbGet(env, '/meowChat/messages').catch(() => ({})),
          ]);
          Object.entries(storyComments || {}).forEach(([sid, cmts]) => {
            Object.entries(cmts || {}).forEach(([cidKey, c]) => {
              if (!c || typeof c !== 'object') return;
              if (String(c.customerId || '') === oldId) {
                ops.push(
                  fbPatch(env, `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(cidKey)}`, {
                    customerId: newId,
                    name: newName,
                  }).catch(() => {})
                );
              }
              Object.entries(c.replies || {}).forEach(([ridKey, r]) => {
                if (r && String(r.customerId || '') === oldId) {
                  ops.push(
                    fbPatch(
                      env,
                      `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(cidKey)}/replies/${encodeURIComponent(ridKey)}`,
                      { customerId: newId, name: newName }
                    ).catch(() => {})
                  );
                }
              });
            });
          });
          Object.entries(readerComm || {}).forEach(([sKey, chaps]) => {
            Object.entries(chaps || {}).forEach(([cKey, chapNode]) => {
              if (!chapNode || typeof chapNode !== 'object') return;
              if (newId !== oldId && chapNode.likes && (chapNode.likes[oldId] || chapNode.likes[safeOldId])) {
                const likeKey = chapNode.likes[oldId] ? oldId : safeOldId;
                ops.push(fbPut(env, `/readerCommunity/${sKey}/${cKey}/likes/${meowSafeKey(newId)}`, true).catch(() => {}));
                ops.push(fbDelete(env, `/readerCommunity/${sKey}/${cKey}/likes/${encodeURIComponent(likeKey)}`).catch(() => {}));
              }
              Object.entries(chapNode.threads || {}).forEach(([pKey, list]) => {
                Object.entries(list || {}).forEach(([itemKey, item]) => {
                  if (item && String(item.uid || '') === oldId) {
                    ops.push(
                      fbPatch(env, `/readerCommunity/${sKey}/${cKey}/threads/${encodeURIComponent(pKey)}/${encodeURIComponent(itemKey)}`, {
                        uid: newId,
                        name: newName,
                      }).catch(() => {})
                    );
                  }
                });
              });
            });
          });
          const walkChatRename = (node, basePath) => {
            if (!node || typeof node !== 'object') return;
            Object.entries(node).forEach(([k, v]) => {
              if (!v || typeof v !== 'object') return;
              const p = `${basePath}/${encodeURIComponent(k)}`;
              if (String(v.uid || v.customerId || '') === oldId) {
                const patch = { name: newName };
                if (v.uid !== undefined) patch.uid = newId;
                if (v.customerId !== undefined) patch.customerId = newId;
                ops.push(fbPatch(env, p, patch).catch(() => {}));
              } else if (!v.at && !v.createdAt && !v.text) {
                walkChatRename(v, p);
              }
            });
          };
          walkChatRename(chatAll, '/meowChat/messages');
        }

        await Promise.all(ops);
        await Promise.all([
          purgeCommentsCache().catch(() => {}),
          syncCustomerPointIndex(env, newId).catch(() => {}),
          purgeRankingCache().catch(() => {}),
        ]);
        const token = await signToken(
          { role: 'customer', cid: newId, exp: Date.now() + 30 * 24 * 3600 * 1000 },
          env
        );
        return json({
          ok: true,
          token,
          customer: {
            id: newId,
            name: newName,
            mail: nextRecord.mail || nextRecord.email || '',
            profileAvatar: nextRecord.profileAvatar || '',
            point: Number(nextRecord.point) || 0,
            createdAt: Number(nextRecord.createdAt) || 0,
            authProvider: nextRecord.authProvider || '',
          },
        });
      }

      if (path === '/api/admin/announcements/save' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { id, text, active, order, remove } = await request.json().catch(() => ({}));
        const aid = String(id || '').trim();

        if (remove) {
          if (!aid) return json({ error: 'Thiếu ID thông báo cần xóa.' }, 400);
          await fbDelete(env, `/meowAnnouncements/${encodeURIComponent(aid)}`);
          return json({ ok: true, deleted: aid });
        }

        const cleanText = String(text || '').trim();
        if (!cleanText) return json({ error: 'Vui lòng nhập nội dung thông báo.' }, 400);
        const payload = {
          text: cleanText,
          title: cleanText,
          active: active !== false,
          order: Number(order) || 1,
          updatedAt: Date.now(),
        };
        if (aid) {
          await fbPatch(env, `/meowAnnouncements/${encodeURIComponent(aid)}`, payload);
          return json({ ok: true, id: aid, item: payload });
        }
        const created = await fbPost(env, '/meowAnnouncements', { ...payload, createdAt: Date.now() });
        return json({ ok: true, id: created?.name || '', item: payload });
      }

      if (path === '/api/web-settings' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const { settings } = body;

        const s = settings && typeof settings === 'object' ? settings : {};
        const allowedBg = ['default', 'pink', 'lavender', 'blue', 'cream', 'mint', 'dark'];
        const allowedFont = ['default', 'be', 'comfortaa', 'arial', 'georgia', 'times'];
        const allowedReaderTheme = ['white', 'cream', 'pink', 'blue', 'night'];
        const rawImg = typeof s.image === 'string' ? s.image.trim() : '';
        const safeImg = rawImg && isValidWebpOrUrl(rawImg) ? rawImg : '';

        const cleanSettings = {
          bg: allowedBg.includes(s.bg) ? s.bg : 'default',
          font: allowedFont.includes(s.font) ? s.font : 'default',
          image: safeImg,
          siteTheme: s.siteTheme === 'dark' ? 'dark' : 'light',
          readerFont: String(s.readerFont || 'Be Vietnam Pro, sans-serif'),
          readerSize: Math.min(32, Math.max(14, Number(s.readerSize) || 18)),
          readerLine: Math.min(2.8, Math.max(1.4, Number(s.readerLine) || 1.9)),
          readerTheme: allowedReaderTheme.includes(s.readerTheme) ? s.readerTheme : 'blue',
          updatedAt: Date.now(),
        };

        const safeKey = encodeURIComponent(cid).replace(/\./g, '%2E');
        await fbPut(env, `/miniMeowWebSettings/${safeKey}`, cleanSettings);
        return json({ ok: true, settings: cleanSettings });
      }

      if (path === '/api/checkin' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;

        const { today } = getVnDateParts();
        const safeCid = encodeURIComponent(cid).replace(/\./g, '%2E');
        const legacyCid = encodeURIComponent(cid);
        const rewardsRaw = await fbGet(env, '/miniMeowAdminConfig/checkinRewards').catch(() => null);

        // Migrate legacy key containing '.' if needed so check-in history is preserved.
        if (safeCid !== legacyCid) {
          const curNode = await fbGet(env, `/meowDailyCheckin/${safeCid}`).catch(() => null);
          if (!curNode) {
            const oldNode = await fbGet(env, `/meowDailyCheckin/${legacyCid}`).catch(() => null);
            if (oldNode && typeof oldNode === 'object') {
              await fbPut(env, `/meowDailyCheckin/${safeCid}`, oldNode).catch(() => {});
            }
          }
        }

        let nextStep = 1;
        const atomicCheckin = await fbUpdateAtomic(env, `/meowDailyCheckin/${safeCid}`, (existing) => {
          if (existing?.lastDate === today) {
            return { __abort: true, error: 'Hôm nay bạn đã điểm danh rồi!' };
          }
          const rawCount = Number(existing?.count);
          const legacyDaysCount =
            existing?.days && typeof existing.days === 'object' ? Object.keys(existing.days).length : 0;
          const prevCount = Number.isFinite(rawCount) && rawCount > 0 ? rawCount : legacyDaysCount;
          const resetCycle = prevCount >= 7;
          nextStep = resetCycle ? 1 : prevCount + 1;
          const baseDays = resetCycle
            ? {}
            : existing?.days && typeof existing.days === 'object'
            ? existing.days
            : {};
          const prevTotal = Number(existing?.totalCheckins ?? prevCount) || 0;
          return {
            count: nextStep,
            totalCheckins: prevTotal + 1,
            lastDate: today,
            days: { ...baseDays, [String(nextStep)]: today },
            updatedAt: Date.now(),
          };
        });
        if (atomicCheckin.__abort) {
          return json({ error: atomicCheckin.error }, 400);
        }

        const defaultRewards = { 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 10, 7: 50 };
        const rewards = { ...defaultRewards, ...(rewardsRaw || {}) };
        const reward = Number(rewards[nextStep] ?? rewards[String(nextStep)] ?? 10) || 10;

        let newBal = 0;
        await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
          const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
          const oldBal = getWalletBalance(walletRaw);
          newBal = oldBal + reward;
          return { ...base, balance: newBal, updatedAt: Date.now() };
        });

        await fbPost(env, `/meowWalletTransactions/${safeCid}`, {
          type: 'checkin',
          amount: reward,
          note: `Điểm danh ngày ${nextStep}/7 (${today})`,
          createdAt: Date.now(),
        });

        return json({ ok: true, reward, step: nextStep, balance: newBal, record: atomicCheckin.data });
      }

      if (path === '/api/wallet/topup' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const rl = await checkRateLimit(request, env, 'wallet_topup', 5, 300, cid);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Bạn vừa gửi yêu cầu nạp tiền, vui lòng đợi vài phút rồi thử lại.');
        }
        const human = await requireHumanProof(request, env, body.turnstileToken);
        if (!human.ok) return json({ error: human.error }, 403);
        const { customerName, amount, billImage } = body;
        const val = Number(amount);
        if (!Number.isFinite(val) || val <= 0) return json({ error: 'Số tiền không hợp lệ.' }, 400);

        const cleanBill = String(billImage || '').trim();
        if (!isValidWebpOrUrl(cleanBill)) {
          return json({ error: 'Ảnh chuyển khoản phải ở định dạng WebP.' }, 400);
        }
        const payload = {
          customerId: cid,
          customerName: String(customerName || cid),
          amount: val,
          billImage: cleanBill,
          status: 'pending',
          createdAt: Date.now(),
        };
        const created = await fbPost(env, '/meowTopupRequests', payload);
        return json({ ok: true, requestId: created?.name || '', status: 'pending' });
      }

      if (path === '/api/wallet/purchase' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const { storyId, type, chapterId } = body;
        const sid = String(storyId || '').trim();
        const chId = String(chapterId || '').trim();
        if (!cid || !sid || !['full', 'chapter'].includes(type)) {
          return json({ error: 'Thông tin mua truyện không hợp lệ.' }, 400);
        }
        if (type === 'chapter' && !chId) {
          return json({ error: 'Thiếu mã chương cần mua.' }, 400);
        }

        const safeCid = encodeURIComponent(cid);
        const safeSid = encodeURIComponent(sid);
        const [storyInfo, chapterData, existingBook, existingChap] = await Promise.all([
          fbGet(env, `/stories/${safeSid}/info`),
          type === 'chapter' ? fbGet(env, `/stories/${safeSid}/chapters/${encodeURIComponent(chId)}`) : Promise.resolve(null),
          fbGet(env, `/customers/${safeCid}/books/${safeSid}`),
          type === 'chapter'
            ? fbGet(env, `/customers/${safeCid}/chapterVip/${safeSid}/${encodeURIComponent(chId)}`)
            : Promise.resolve(null),
        ]);

        if (!storyInfo) return json({ error: 'Không tìm thấy truyện.' }, 404);
        if (type === 'full' && existingBook) {
          const w = await fbGet(env, `/meowWallet/${safeCid}`);
          return json({ ok: true, alreadyOwned: true, balance: getWalletBalance(w) });
        }
        if (type === 'chapter' && (existingBook || existingChap)) {
          const w = await fbGet(env, `/meowWallet/${safeCid}`);
          return json({ ok: true, alreadyOwned: true, balance: getWalletBalance(w) });
        }

        const price =
          type === 'full'
            ? parseChapterPrice(storyInfo.fullPrice ?? storyInfo.price ?? 0)
            : extractChapterPrice(chapterData);

        if (!Number.isFinite(price) || price <= 0) {
          return json({ error: 'Truyện/chương này chưa cài đặt giá bán hoặc đang miễn phí.' }, 400);
        }

        let newBal = 0;
        const walletAtomic = await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
          const oldBal = getWalletBalance(walletRaw);
          if (oldBal < price) {
            return { __abort: true, error: 'Số dư ví không đủ' };
          }
          newBal = oldBal - price;
          const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
          return { ...base, balance: newBal, updatedAt: Date.now() };
        });
        if (walletAtomic.__abort) {
          return json({ error: walletAtomic.error }, 400);
        }

        const purchaseKey = type === 'full' ? `full_${sid}` : `chap_${sid}_${chId}`;
        const storyTitle = storyInfo.title || storyInfo.name || sid;
        const chapTitle = chapterData?.title || `Chương ${chId}`;

        const tasks = [
          fbPut(env, `/meowPurchases/${safeCid}/${encodeURIComponent(purchaseKey)}`, {
            customerId: cid,
            storyId: sid,
            title: storyTitle,
            type,
            chapterId: type === 'chapter' ? chId : '',
            chapterTitle: type === 'chapter' ? chapTitle : '',
            price,
            createdAt: Date.now(),
          }),
          fbPost(env, `/meowWalletTransactions/${safeCid}`, {
            type: 'purchase',
            amount: -price,
            note: type === 'full' ? `Mua full bộ: ${storyTitle}` : `Mở khóa ${chapTitle} - ${storyTitle}`,
            createdAt: Date.now(),
          }),
        ];

        if (type === 'full') {
          tasks.push(fbPut(env, `/customers/${safeCid}/books/${safeSid}`, true));
        } else {
          tasks.push(fbPut(env, `/customers/${safeCid}/chapterVip/${safeSid}/${encodeURIComponent(chId)}`, true));
        }

        await Promise.all(tasks);
        return json({ ok: true, balance: newBal, price, purchaseKey });
      }

      if (path === '/api/story/view' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const { storyId, chapterId, chapterTitle, storyTitle } = body;
        const sid = String(storyId || '').trim();
        const chId = String(chapterId || '').trim();
        if (!sid || !chId) return json({ error: 'Thiếu storyId hoặc chapterId' }, 400);

        const viewRl = await checkRateLimit(request, env, 'story_view', 1, 60, `${sid}:${chId}`);
        if (!viewRl.allowed) {
          return json({ ok: true, deduped: true });
        }

        const safeSid = encodeURIComponent(sid);
        const safeChId = encodeURIComponent(chId);
        const curViews = Number(await fbGet(env, `/stories/${safeSid}/chapters/${safeChId}/views`).catch(() => 0)) || 0;
        const nextViews = curViews + 1;
        const ops = [
          fbPut(env, `/stories/${safeSid}/chapters/${safeChId}/views`, nextViews),
          fbPut(env, `/storyCatalog/${safeSid}/chapters/${safeChId}/views`, nextViews),
        ];

        const cid = await resolveCidValue(request, env, body.customerId);
        if (cid) {
          ops.push(
            fbPut(env, `/meowReadingHistory/${encodeURIComponent(cid)}/${safeSid}`, {
              storyId: sid,
              storyTitle: String(storyTitle || sid),
              chapterId: chId,
              chapterTitle: String(chapterTitle || `Chương ${chId}`),
              updatedAt: Date.now(),
            })
          );
        }
        await Promise.all(ops);
        return json({ ok: true, views: nextViews });
      }

      if (path === '/api/wallet/points/redeem' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const count = Math.floor(Number(body.points) || 0);
        if (!cid || count <= 0) return json({ error: 'Số điểm muốn đổi không hợp lệ.' }, 400);

        const safeCid = encodeURIComponent(cid);
        const [txUser, vipGrants] = await Promise.all([
          fbGet(env, `/meowWalletTransactions/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowVipPointGrants/${safeCid}`).catch(() => ({})),
        ]);

        const eligible = computeCustomerEligibleAmount(txUser, vipGrants);

        const earned = Math.floor(eligible / 100000);
        const bonus = count * 10000;
        let newBal = 0;
        let nextAvailable = 0;

        const atomicRedeem = await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
          const used = Number(walletRaw?.pointsRedeemedV2 || 0);
          const available = Math.max(0, earned - used);
          if (count > available) {
            return { __abort: true, error: `Bạn chỉ còn ${available} điểm có thể đổi.` };
          }
          nextAvailable = available - count;
          const oldBal = getWalletBalance(walletRaw);
          newBal = oldBal + bonus;
          const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
          return {
            ...base,
            balance: newBal,
            pointsRedeemedV2: used + count,
            updatedAt: Date.now(),
          };
        });
        if (atomicRedeem.__abort) {
          return json({ error: atomicRedeem.error }, 400);
        }

        await fbPost(env, `/meowWalletTransactions/${safeCid}`, {
          type: 'points_redeem',
          amount: bonus,
          note: `Đổi ${count} điểm tích thành ${bonus.toLocaleString('vi-VN')}đ`,
          createdAt: Date.now(),
        });

        return json({ ok: true, pointsRedeemed: count, bonus, balance: newBal, availablePoints: nextAvailable });
      }

      if (path === '/api/wallet/purchase-bulk' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const { mode, storyId, chapterIds, storyIds } = body;
        const safeCid = encodeURIComponent(cid);

        if (mode === 'chapters') {
          const sid = String(storyId || '').trim();
          const ids = Array.isArray(chapterIds) ? [...new Set(chapterIds.map((x) => String(x).trim()).filter(Boolean))] : [];
          if (!sid || ids.length === 0) return json({ error: 'Chưa chọn chương nào để mua.' }, 400);

          const safeSid = encodeURIComponent(sid);
          const [storyInfo, chaptersRaw, existingBook, existingChaps] = await Promise.all([
            fbGet(env, `/stories/${safeSid}/info`),
            fbGet(env, `/stories/${safeSid}/chapters`),
            fbGet(env, `/customers/${safeCid}/books/${safeSid}`),
            fbGet(env, `/customers/${safeCid}/chapterVip/${safeSid}`),
          ]);
          if (!storyInfo || !chaptersRaw) return json({ error: 'Không tìm thấy truyện hoặc chương.' }, 404);
          if (existingBook) {
            const w = await fbGet(env, `/meowWallet/${safeCid}`);
            return json({ ok: true, alreadyOwned: true, balance: getWalletBalance(w), boughtCount: 0 });
          }

          const toBuy = [];
          let total = 0;
          for (const chId of ids) {
            if (existingChaps?.[chId]) continue;
            const ch = Array.isArray(chaptersRaw) ? chaptersRaw[Number(chId)] : chaptersRaw[chId];
            const p = extractChapterPrice(ch);
            if (ch && extractChapterVip(ch, p) && p > 0) {
              toBuy.push({ id: chId, title: ch.title || `Chương ${chId}`, price: p });
              total += p;
            }
          }
          if (toBuy.length === 0) return json({ error: 'Các chương đã chọn đều miễn phí hoặc đã mở khóa.' }, 400);

          let newBal = 0;
          const now = Date.now();
          const walletAtomic = await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
            const oldBal = getWalletBalance(walletRaw);
            if (oldBal < total) {
              return { __abort: true, error: `Số dư ví không đủ, cần ${total.toLocaleString('vi-VN')}đ.` };
            }
            newBal = oldBal - total;
            const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
            return { ...base, balance: newBal, updatedAt: now };
          });
          if (walletAtomic.__abort) return json({ error: walletAtomic.error }, 400);

          const storyTitle = storyInfo.title || storyInfo.name || sid;
          const chapVipPatch = {};
          const purPatch = {};
          toBuy.forEach((c) => {
            chapVipPatch[c.id] = true;
            purPatch[`chap_${sid}_${c.id}`] = {
              customerId: cid,
              storyId: sid,
              title: storyTitle,
              type: 'chapter',
              chapterId: c.id,
              chapterTitle: c.title,
              price: c.price,
              createdAt: now,
            };
          });

          await Promise.all([
            fbPatch(env, `/customers/${safeCid}/chapterVip/${safeSid}`, chapVipPatch),
            fbPatch(env, `/meowPurchases/${safeCid}`, purPatch),
            fbPost(env, `/meowWalletTransactions/${safeCid}`, {
              type: 'purchase',
              amount: -total,
              note: `Mua ${toBuy.length} chương lẻ: ${storyTitle}`,
              createdAt: now,
            }),
          ]);

          return json({ ok: true, balance: newBal, total, boughtCount: toBuy.length });
        }

        if (mode === 'full_books') {
          const ids = Array.isArray(storyIds) ? [...new Set(storyIds.map((x) => String(x).trim()).filter(Boolean))] : [];
          if (ids.length === 0) return json({ error: 'Chưa chọn bộ truyện nào.' }, 400);

          const existingBooks = await fbGet(env, `/customers/${safeCid}/books`);

          const infos = await Promise.all(
            ids.map(async (sid) => {
              if (existingBooks?.[sid]) return null;
              const info = await fbGet(env, `/stories/${encodeURIComponent(sid)}/info`).catch(() => null);
              const price = Number(info?.fullPrice ?? info?.price ?? 0);
              if (!info || price <= 0) return null;
              return { id: sid, title: info.title || info.name || sid, price };
            })
          );

          const toBuy = infos.filter(Boolean);
          if (toBuy.length === 0) return json({ error: 'Các truyện đã chọn đều đã sở hữu hoặc chưa có giá full bộ.' }, 400);

          const subtotal = toBuy.reduce((s, x) => s + x.price, 0);
          const discountRate = subtotal >= 1000000 ? 0.1 : subtotal >= 500000 ? 0.05 : 0;
          const total = Math.round(subtotal * (1 - discountRate));

          let newBal = 0;
          const now = Date.now();
          const walletAtomic = await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
            const oldBal = getWalletBalance(walletRaw);
            if (oldBal < total) {
              return { __abort: true, error: `Số dư ví không đủ, cần ${total.toLocaleString('vi-VN')}đ.` };
            }
            newBal = oldBal - total;
            const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
            return { ...base, balance: newBal, updatedAt: now };
          });
          if (walletAtomic.__abort) return json({ error: walletAtomic.error }, 400);

          const booksPatch = {};
          const purPatch = {};
          toBuy.forEach((b) => {
            booksPatch[b.id] = true;
            purPatch[`full_${b.id}`] = {
              customerId: cid,
              storyId: b.id,
              title: b.title,
              type: 'full',
              price: b.price,
              createdAt: now,
            };
          });

          await Promise.all([
            fbPatch(env, `/customers/${safeCid}/books`, booksPatch),
            fbPatch(env, `/meowPurchases/${safeCid}`, purPatch),
            fbPost(env, `/meowWalletTransactions/${safeCid}`, {
              type: 'purchase',
              amount: -total,
              note: `Mua combo ${toBuy.length} full bộ${discountRate ? ` · giảm ${discountRate * 100}%` : ''}`,
              createdAt: now,
            }),
          ]);

          return json({ ok: true, balance: newBal, subtotal, discountRate, total, boughtCount: toBuy.length });
        }

        return json({ error: 'Chế độ mua hàng loạt không hợp lệ.' }, 400);
      }

      if (path === '/api/wallet/redeem' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const rl = await checkRateLimit(request, env, 'wallet_redeem', 6, 60, cid);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Bạn thử nhập mã quá nhanh, vui lòng đợi 1 phút.');
        }
        const tsCheck = await verifyTurnstileToken(body.turnstileToken, request, env);
        if (!tsCheck.ok) return json({ error: tsCheck.error }, 403);
        const vCode = String(body.code || '').trim().toUpperCase();
        if (!cid || !vCode) return json({ error: 'Thiếu ID khách hoặc mã voucher' }, 400);

        const safeVCode = encodeURIComponent(vCode);
        const now = Date.now();
        let amount = 0;

        const atomicVoucher = await fbUpdateAtomic(env, `/meowVouchers/${safeVCode}`, (voucher) => {
          if (!voucher) return { __abort: true, status: 404, error: 'Mã voucher không tồn tại' };

          const slots = Number.isFinite(Number(voucher.slots)) ? Math.max(1, Number(voucher.slots)) : 1;
          const usedByObj = voucher.usedBy && typeof voucher.usedBy === 'object' ? { ...voucher.usedBy } : {};
          const alreadyUsedByThisUser =
            typeof voucher.usedBy === 'string' ? voucher.usedBy === cid : Boolean(usedByObj[cid]);
          if (alreadyUsedByThisUser) return { __abort: true, status: 400, error: 'ID này đã sử dụng mã voucher này rồi.' };

          const usedCount =
            Number(voucher.usedCount) ||
            (typeof voucher.usedBy === 'string' && voucher.usedBy ? 1 : Object.keys(usedByObj).length);
          if (voucher.used || usedCount >= slots) {
            return { __abort: true, status: 400, error: 'Mã voucher đã hết lượt sử dụng.' };
          }

          amount = Number(voucher.amount || 0);
          const nextCount = usedCount + 1;
          return slots > 1
            ? {
                ...voucher,
                usedBy: { ...usedByObj, [cid]: now },
                usedCount: nextCount,
                used: nextCount >= slots,
                usedAt: now,
              }
            : {
                ...voucher,
                used: true,
                usedBy: cid,
                usedCount: 1,
                usedAt: now,
              };
        });

        if (atomicVoucher.__abort) {
          return json({ error: atomicVoucher.error }, atomicVoucher.status || 400);
        }

        let newBal = 0;
        await fbUpdateAtomic(env, `/meowWallet/${encodeURIComponent(cid)}`, (walletRaw) => {
          const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
          const oldBal = getWalletBalance(walletRaw);
          newBal = oldBal + amount;
          return { ...base, balance: newBal, updatedAt: now };
        });

        await fbPost(env, `/meowWalletTransactions/${encodeURIComponent(cid)}`, {
          type: 'voucher',
          amount,
          note: `Nạp voucher ${vCode}`,
          createdAt: now,
        });

        return json({ ok: true, amount, balance: newBal });
      }

      if (path === '/api/wallet/donate' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const fromCid = authRes.cid;

        const editorId = String(body.editorId || '').trim();
        const amount = Math.floor(Number(body.amount) || 0);
        const message = String(body.message || '').trim().slice(0, 200);
        const storyId = String(body.storyId || '').trim();
        if (!editorId) return json({ error: 'Thiếu thông tin người nhận.' }, 400);
        if (fromCid === editorId) {
          return json({ error: 'Bạn không thể tự donate cho chính mình.' }, 400);
        }
        if (!Number.isFinite(amount) || amount < 1000 || amount > 50_000_000) {
          return json({ error: 'Số tiền donate tối thiểu 1.000đ.' }, 400);
        }

        const safeFrom = encodeURIComponent(fromCid);
        const safeTo = encodeURIComponent(editorId);
        const [fromCust, editorProfile] = await Promise.all([
          fbGet(env, `/customers/${safeFrom}`).catch(() => null),
          fbGet(env, `/meowEditors/${safeTo}`).catch(() => null),
        ]);
        if (!editorProfile || editorProfile.active === false) {
          return json({ error: 'Nhà edit không tồn tại hoặc chưa mở nhận donate.' }, 404);
        }

        let fromBal = 0;
        const deduct = await fbUpdateAtomic(env, `/meowWallet/${safeFrom}`, (walletRaw) => {
          const oldBal = getWalletBalance(walletRaw);
          if (oldBal < amount) {
            return { __abort: true, error: 'Số dư ví không đủ để donate.' };
          }
          fromBal = oldBal - amount;
          const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
          return { ...base, balance: fromBal, updatedAt: Date.now() };
        });
        if (deduct?.__abort) return json({ error: deduct.error }, 400);

        try {
          await fbUpdateAtomic(env, `/meowWallet/${safeTo}`, (walletRaw) => {
            const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
            const oldBal = getWalletBalance(walletRaw);
            return { ...base, balance: oldBal + amount, updatedAt: Date.now() };
          });
        } catch (err) {
          await fbUpdateAtomic(env, `/meowWallet/${safeFrom}`, (walletRaw) => {
            const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
            return { ...base, balance: getWalletBalance(walletRaw) + amount, updatedAt: Date.now() };
          }).catch(() => {});
          return json({ error: err.message || 'Donate thất bại.' }, 500);
        }

        const now = Date.now();
        const fromName = String(fromCust?.name || fromCust?.displayName || fromCid);
        const toName = String(editorProfile.name || editorId);
        await Promise.all([
          fbUpdateAtomic(env, `/meowEditors/${safeTo}`, (edRaw) => {
            const base = edRaw && typeof edRaw === 'object' ? { ...edRaw } : editorProfile;
            return { ...base, totalDonate: (Number(base.totalDonate) || 0) + amount, updatedAt: now };
          }).catch(() => {}),
          fbPost(env, `/meowWalletTransactions/${safeFrom}`, {
            type: 'donate_out',
            amount: -amount,
            editorId,
            storyId,
            note: `Donate cho ${toName}${message ? `: ${message}` : ''}`,
            createdAt: now,
          }),
          fbPost(env, `/meowWalletTransactions/${safeTo}`, {
            type: 'donate_in',
            amount,
            fromCustomerId: fromCid,
            storyId,
            note: `Nhận donate từ ${fromName}${message ? `: ${message}` : ''}`,
            createdAt: now,
          }),
        ]);
        await purgeHomeCache();

        return json({ ok: true, balance: fromBal, amount, editorId });
      }

      if (path === '/api/admin/voucher/create' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { amount, slots, quantity } = await request.json().catch(() => ({}));
        const value = Number(amount);
        const slotCount = Math.max(1, Math.floor(Number(slots) || 1));
        const qty = Math.min(50, Math.max(1, Math.floor(Number(quantity) || 1)));
        if (!Number.isFinite(value) || value <= 0) {
          return json({ error: 'Số tiền không hợp lệ' }, 400);
        }
        const label = value >= 1000 ? `${Math.round(value / 1000)}K` : `${value}D`;
        const now = Date.now();
        const codes = [];
        const usedSet = new Set();
        for (let i = 0; i < qty; i += 1) {
          let code = '';
          do {
            code = `MEOW${label}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
          } while (usedSet.has(code));
          usedSet.add(code);
          codes.push(code);
        }
        await Promise.all(
          codes.map((code) =>
            fbPut(env, `/meowVouchers/${code}`, {
              code,
              amount: value,
              slots: slotCount,
              usedCount: 0,
              used: false,
              createdAt: now,
            })
          )
        );
        return json({ ok: true, code: codes[0], codes, count: codes.length, amount: value, slots: slotCount });
      }

      if (path === '/api/admin/voucher/revoke' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { code } = await request.json().catch(() => ({}));
        const vCode = String(code || '').trim().toUpperCase();
        if (!vCode) return json({ error: 'Thiếu mã voucher' }, 400);
        await fbDelete(env, `/meowVouchers/${encodeURIComponent(vCode)}`);
        return json({ ok: true, code: vCode });
      }

      if (path === '/api/admin/topup/approve' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { requestId, approve, reason } = await request.json().catch(() => ({}));
        const rid = String(requestId || '').trim();
        if (!rid) return json({ error: 'Thiếu mã yêu cầu nạp tiền' }, 400);

        const reqData = await fbGet(env, `/meowTopupRequests/${encodeURIComponent(rid)}`);
        if (!reqData) return json({ error: 'Không tìm thấy yêu cầu nạp tiền' }, 404);
        if (reqData.status && reqData.status !== 'pending') {
          return json({ error: `Yêu cầu đã được xử lý (${reqData.status})` }, 400);
        }

        if (approve) {
          const cid = String(reqData.customerId || '').trim();
          const amount = Number(reqData.amount || 0);
          if (!cid || amount <= 0) return json({ error: 'Dữ liệu yêu cầu không hợp lệ' }, 400);

          const safeCid = encodeURIComponent(cid);
          let newBal = 0;
          await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
            const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
            newBal = getWalletBalance(walletRaw) + amount;
            return { ...base, balance: newBal, updatedAt: Date.now() };
          });

          await Promise.all([
            fbPost(env, `/meowWalletTransactions/${safeCid}`, {
              type: 'deposit',
              source: 'topup_request',
              customerId: cid,
              amount,
              note: 'Nạp chuyển khoản được duyệt',
              imageUrl: reqData.billImage || '',
              createdAt: Date.now(),
            }),
            fbPatch(env, `/meowTopupRequests/${encodeURIComponent(rid)}`, {
              status: 'approved',
              reviewedAt: Date.now(),
            }),
            pushUserNotification(env, cid, {
              type: 'topup_approved',
              title: 'Nạp tiền đã được duyệt',
              body: `+${amount.toLocaleString('vi-VN')}đ đã vào ví Meow (có cộng điểm tích lũy).`,
              url: '/wallet?tab=history',
            }),
          ]);
          await Promise.all([syncCustomerPointIndex(env, cid), purgeRankingCache()]).catch(() => {});
          return json({ ok: true, status: 'approved', balance: newBal, customerId: cid, amount });
        }

        const rejectReason = String(reason || '').trim().slice(0, 300);
        const rejectPatch = {
          status: 'rejected',
          reviewedAt: Date.now(),
        };
        if (rejectReason) rejectPatch.rejectReason = rejectReason;

        await Promise.all([
          fbPatch(env, `/meowTopupRequests/${encodeURIComponent(rid)}`, rejectPatch),
          reqData.customerId
            ? pushUserNotification(env, reqData.customerId, {
                type: 'topup_rejected',
                title: 'Yêu cầu nạp tiền bị từ chối',
                body: rejectReason
                  ? `Yêu cầu nạp ${Number(reqData.amount || 0).toLocaleString('vi-VN')}đ bị từ chối. Lý do: ${rejectReason}`
                  : `Yêu cầu nạp ${Number(reqData.amount || 0).toLocaleString('vi-VN')}đ chưa được duyệt. Vui lòng kiểm tra lại biên lai.`,
                url: '/wallet?tab=topup',
              })
            : Promise.resolve(),
        ]);
        return json({ ok: true, status: 'rejected', rejectReason });
      }

      if (path === '/api/admin/story/save' && request.method === 'POST') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const body = await request.json().catch(() => ({}));
        const rawTitle = String(body.title || '').trim();
        if (!rawTitle) return json({ error: 'Vui lòng nhập tên truyện' }, 400);

        const rawSid = String(body.storyId || '').trim();
        const slug = rawSid
          ? rawSid.replace(/[^a-zA-Z0-9_-]+/g, '-')
          : `story-${Date.now()}`;

        const safeSid = encodeURIComponent(slug);
        const existingInfo = await fbGet(env, `/stories/${safeSid}/info`).catch(() => null);
        if (!actor.isAdmin && existingInfo && String(existingInfo.uploaderId || '') !== actor.editorCid) {
          return json({ error: 'Bạn chỉ có quyền sửa truyện và giá của riêng bạn.' }, 403);
        }

        const tags = Array.isArray(body.tags)
          ? body.tags.filter(Boolean)
          : String(body.tags || '')
              .split(/[,|]/)
              .map((s) => s.trim())
              .filter(Boolean);

        const cleanCover = String(body.cover || '').trim();
        if (!isValidWebpOrUrl(cleanCover)) {
          return json({ error: 'Ảnh bìa tải lên phải ở định dạng WebP.' }, 400);
        }

        let uploaderId = String(existingInfo?.uploaderId || '');
        let uploaderName = String(existingInfo?.uploaderName || '');
        if (!actor.isAdmin) {
          uploaderId = actor.editorCid;
          uploaderName = actor.editorName;
        } else if (typeof body.uploaderId === 'string') {
          const pickedCid = body.uploaderId.trim();
          uploaderId = pickedCid;
          if (pickedCid) {
            const ed = await fbGet(env, `/meowEditors/${encodeURIComponent(pickedCid)}`).catch(() => null);
            uploaderName = String(ed?.name || pickedCid);
          } else {
            uploaderName = '';
          }
        }

        const info = {
          title: rawTitle,
          author: String(body.author || '').trim(),
          status: String(body.status || 'ĐANG RA'),
          fullPrice: Number(body.fullPrice) || 0,
          tags,
          summary: String(body.summary || '').trim(),
          cover: cleanCover,
          uploaderId,
          uploaderName,
          updatedAt: Date.now(),
        };

        await Promise.all([
          fbPatch(env, `/stories/${safeSid}/info`, info),
          fbPatch(env, `/storyCatalog/${safeSid}`, info),
        ]);
        await purgeHomeCache();
        return json({ ok: true, storyId: slug, info });
      }

      if (path === '/api/admin/story/delete' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { storyId } = await request.json().catch(() => ({}));
        const sid = String(storyId || '').trim();
        if (!sid) return json({ error: 'Thiếu ID truyện' }, 400);

        const safeSid = encodeURIComponent(sid);
        const banners = await fbGet(env, '/featuredBanner').catch(() => []);
        const tasks = [
          fbDelete(env, `/stories/${safeSid}`),
          fbDelete(env, `/storyCatalog/${safeSid}`),
        ];

        if (Array.isArray(banners)) {
          const filtered = banners.filter((b) => b && String(b.id || b.storyId) !== sid);
          if (filtered.length !== banners.length) {
            tasks.push(fbPut(env, '/featuredBanner', filtered));
          }
        }
        await Promise.all(tasks);
        await purgeHomeCache();
        return json({ ok: true, storyId: sid });
      }

      if (path === '/api/admin/chapter/save' && request.method === 'POST') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const body = await request.json().catch(() => ({}));
        const sid = String(body.storyId || '').trim();
        const chId = String(body.chapterId || '').trim();
        const chTitle = String(body.title || '').trim();
        const content = String(body.content || '');
        const price = Number(body.price) || 0;
        if (!sid || !chId || !chTitle) {
          return json({ error: 'Thiếu ID truyện, số chương hoặc tên chương' }, 400);
        }

        const access = await canActorManageStory(env, actor, sid);
        if (!access.ok) return json({ error: access.error }, access.status);

        const plainWords = content.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
        const requiredPoints = Math.max(0, Math.floor(Number(body.requiredPoints) || 0));
        const meta = {
          title: chTitle,
          vip: Boolean(body.vip || price > 0 || requiredPoints > 0),
          price,
          requiredPoints,
          wordCount: plainWords,
          updatedAt: Date.now(),
        };
        const safeSid = encodeURIComponent(sid);
        const safeChId = encodeURIComponent(chId);

        await Promise.all([
          fbPut(env, `/stories/${safeSid}/chapters/${safeChId}`, { ...meta, content }),
          fbPut(env, `/storyCatalog/${safeSid}/chapters/${safeChId}`, meta),
        ]);
        await purgeHomeCache();
        return json({ ok: true, storyId: sid, chapterId: chId });
      }

      if (path === '/api/admin/chapter/delete' && request.method === 'POST') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const { storyId, chapterId } = await request.json().catch(() => ({}));
        const sid = String(storyId || '').trim();
        const chId = String(chapterId || '').trim();
        if (!sid || !chId) return json({ error: 'Thiếu ID truyện hoặc mã chương' }, 400);

        const access = await canActorManageStory(env, actor, sid);
        if (!access.ok) return json({ error: access.error }, access.status);

        const safeSid = encodeURIComponent(sid);
        const safeChId = encodeURIComponent(chId);
        await Promise.all([
          fbDelete(env, `/stories/${safeSid}/chapters/${safeChId}`),
          fbDelete(env, `/storyCatalog/${safeSid}/chapters/${safeChId}`),
        ]);
        await purgeHomeCache();
        return json({ ok: true, storyId: sid, chapterId: chId });
      }

      if (path === '/api/admin/pricing/chapters' && request.method === 'GET') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const sid = String(url.searchParams.get('storyId') || '').trim();
        if (!sid) return json({ error: 'Thiếu storyId' }, 400);
        const access = await canActorManageStory(env, actor, sid);
        if (!access.ok) return json({ error: access.error }, access.status);

        const safeSid = encodeURIComponent(sid);
        const [rawChaps, catChaps] = await Promise.all([
          fbGet(env, `/stories/${safeSid}/chapters`).catch(() => null),
          fbGet(env, `/storyCatalog/${safeSid}/chapters`).catch(() => null),
        ]);

        const toEntries = (obj) =>
          Array.isArray(obj)
            ? obj.map((c, idx) => [String(idx), c]).filter(([, c]) => c && typeof c === 'object')
            : Object.entries(obj || {}).filter(([, c]) => c && typeof c === 'object');

        const fullMap = Object.fromEntries(toEntries(rawChaps));
        const catMap = Object.fromEntries(toEntries(catChaps));
        const allIds = Array.from(new Set([...Object.keys(fullMap), ...Object.keys(catMap)]));

        const numExtract = (idStr) => {
          const m = String(idStr || '').match(/\d+(?:\.\d+)?/);
          return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER;
        };

        let catalogOutOfSyncCount = 0;
        let legacyPriceCount = 0;

        const chapters = allIds
          .map((cid) => {
            const fullC = fullMap[cid] || {};
            const catC = catMap[cid] || {};
            const merged = { ...catC, ...fullC };
            const fullPrice = extractChapterPrice(fullC);
            const catPrice = extractChapterPrice(catC);
            const price = fullPrice > 0 ? fullPrice : catPrice;
            const reqPts = extractChapterRequiredPoints(merged);
            const fullVip = extractChapterVip(fullC, fullPrice, reqPts);
            const catVip = extractChapterVip(catC, catPrice, reqPts);
            const vip = fullVip || catVip;

            const hasLegacyKey =
              fullC.chapterPrice !== undefined ||
              fullC.vipPrice !== undefined ||
              fullC.unlockPrice !== undefined ||
              fullC.cost !== undefined ||
              fullC.coinPrice !== undefined ||
              typeof fullC.price === 'string';
            if (hasLegacyKey && price > 0) legacyPriceCount++;

            const catStoredPrice = Number(catC?.price ?? 0) || 0;
            const catStoredVip = Boolean(catC?.vip);
            if (!catMap[cid] || catStoredPrice !== price || catStoredVip !== vip) {
              catalogOutOfSyncCount++;
            }

            return {
              id: cid,
              title: String(merged.title || merged.name || `Chương ${cid}`),
              vip,
              price,
              requiredPoints: reqPts,
              updatedAt: Number(merged.updatedAt || merged.createdAt || 0) || 0,
            };
          })
          .sort((a, b) => {
            const na = numExtract(a.id);
            const nb = numExtract(b.id);
            if (na !== nb) return na - nb;
            return String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
          });

        return json({
          ok: true,
          storyId: sid,
          chapters,
          catalogOutOfSyncCount,
          legacyPriceCount,
        });
      }

      if (path === '/api/admin/pricing/bulk' && request.method === 'POST') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const body = await request.json().catch(() => ({}));
        const sid = String(body.storyId || '').trim();
        if (!sid) {
          return json({ error: 'Thiếu thông tin truyện cần set giá' }, 400);
        }

        const access = await canActorManageStory(env, actor, sid);
        if (!access.ok) return json({ error: access.error }, access.status);

        const safeSid = encodeURIComponent(sid);
        const [chapters, catalogChapters] = await Promise.all([
          fbGet(env, `/stories/${safeSid}/chapters`).catch(() => null),
          fbGet(env, `/storyCatalog/${safeSid}/chapters`).catch(() => null),
        ]);
        if (!chapters && !catalogChapters) {
          return json({ error: 'Truyện chưa có chương nào' }, 404);
        }

        const toEntries = (obj) =>
          Array.isArray(obj)
            ? obj.map((c, idx) => [String(idx), c]).filter(([, c]) => c && typeof c === 'object')
            : Object.entries(obj || {}).filter(([, c]) => c && typeof c === 'object');

        const fullMap = Object.fromEntries(toEntries(chapters));
        const catMap = Object.fromEntries(toEntries(catalogChapters));

        const patchFull = {};
        const patchCatalog = {};
        let updatedCount = 0;

        if (Array.isArray(body.items)) {
          if (body.items.length === 0) {
            return json({ error: 'Chưa có thay đổi giá chương nào để lưu.' }, 400);
          }
          for (const item of body.items) {
            const cid = String(item?.chapterId ?? item?.id ?? '').trim();
            if (!cid) continue;
            const existing = fullMap[cid] || catMap[cid];
            if (!existing) continue;

            const rawItemPrice = item?.price;
            const val =
              rawItemPrice === '' || rawItemPrice === null || rawItemPrice === undefined
                ? 0
                : parseChapterPrice(rawItemPrice);
            if (typeof rawItemPrice === 'number' && (!Number.isFinite(rawItemPrice) || rawItemPrice < 0)) {
              return json({ error: `Giá chương ${cid} không hợp lệ` }, 400);
            }
            const reqPts = extractChapterRequiredPoints(existing);
            const vipFlag = val > 0 || reqPts > 0 ? true : Boolean(item?.vip);

            if (fullMap[cid]) {
              patchFull[`${cid}/vip`] = vipFlag;
              patchFull[`${cid}/price`] = val;
              for (const legacyKey of ['chapterPrice', 'cost', 'coinPrice', 'vipPrice', 'unlockPrice']) {
                if (fullMap[cid][legacyKey] !== undefined) patchFull[`${cid}/${legacyKey}`] = null;
              }
            }
            patchCatalog[`${cid}/vip`] = vipFlag;
            patchCatalog[`${cid}/price`] = val;
            if (!catMap[cid]?.title) {
              patchCatalog[`${cid}/title`] = String(existing.title || existing.name || `Chương ${cid}`);
            }
            if (reqPts > 0 && Number(catMap[cid]?.requiredPoints || 0) !== reqPts) {
              patchCatalog[`${cid}/requiredPoints`] = reqPts;
            }
            updatedCount++;
          }
        } else {
          const rawNum = Number(body.price);
          const minNum = Number(body.fromChapter) || 1;
          if (!Number.isFinite(rawNum) || rawNum < 0) {
            return json({ error: 'Thông tin set giá không hợp lệ' }, 400);
          }
          const val = Math.floor(rawNum);
          for (const [cid] of Object.entries(fullMap)) {
            const numMatch = cid.match(/\d+/);
            const chNum = numMatch ? Number(numMatch[0]) : Number(cid);
            if (!Number.isFinite(chNum) || chNum >= minNum) {
              patchFull[`${cid}/vip`] = val > 0;
              patchFull[`${cid}/price`] = val;
              patchCatalog[`${cid}/vip`] = val > 0;
              patchCatalog[`${cid}/price`] = val;
              updatedCount++;
            }
          }
        }

        if (updatedCount > 0) {
          const writes = [fbPatch(env, `/storyCatalog/${safeSid}/chapters`, patchCatalog)];
          if (Object.keys(patchFull).length > 0) {
            writes.push(fbPatch(env, `/stories/${safeSid}/chapters`, patchFull));
          }
          await Promise.all(writes);
          await purgeHomeCache();
        }
        return json({ ok: true, updatedCount });
      }

      if (path === '/api/admin/vip/grant' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { customerId, storyId, chapterId, title, grantPoints, pointAmount } = await request.json().catch(() => ({}));
        const cid = String(customerId || '').trim();
        const sid = String(storyId || '').trim();
        const chId = String(chapterId || '').trim();
        if (!cid || !sid) return json({ error: 'Thiếu ID khách hàng hoặc ID truyện' }, 400);

        const safeCid = encodeURIComponent(cid);
        const safeSid = encodeURIComponent(sid);
        const withPoints = Boolean(grantPoints);
        const now = Date.now();
        let resolvedPointAmt = Math.floor(Number(pointAmount) || 0);

        if (withPoints && resolvedPointAmt <= 0) {
          if (chId) {
            const chRaw = await fbGet(env, `/stories/${safeSid}/chapters/${encodeURIComponent(chId)}`).catch(() => null);
            resolvedPointAmt = Math.floor(Number(chRaw?.price) || 0);
          } else {
            const sInfo = await fbGet(env, `/stories/${safeSid}/info`).catch(() => null);
            resolvedPointAmt = Math.floor(Number(sInfo?.fullPrice || sInfo?.price) || 0);
          }
          if (resolvedPointAmt <= 0) {
            return json({ error: 'Vui lòng nhập số tiền (đ) hợp lệ để tính điểm khi cấp VIP.' }, 400);
          }
        }

        const ops = [];
        const purchaseKey = chId ? `chap_${sid}_${chId}` : `full_${sid}`;
        if (chId) {
          ops.push(fbPut(env, `/customers/${safeCid}/chapterVip/${safeSid}/${encodeURIComponent(chId)}`, true));
        } else {
          ops.push(fbPut(env, `/customers/${safeCid}/books/${safeSid}`, true));
        }

        ops.push(
          fbPut(env, `/meowPurchases/${safeCid}/${encodeURIComponent(purchaseKey)}`, {
            customerId: cid,
            storyId: sid,
            ...(chId ? { chapterId: chId } : {}),
            title: String(title || sid),
            type: chId ? 'chapter' : 'full',
            grantedByAdmin: true,
            grantPoints: withPoints,
            createdAt: now,
          })
        );

        if (withPoints) {
          ops.push(
            fbPut(env, `/meowVipPointGrants/${safeCid}/${encodeURIComponent(purchaseKey)}`, {
              id: purchaseKey,
              customerId: cid,
              storyId: sid,
              chapterId: chId,
              type: chId ? 'chapter' : 'full',
              amount: resolvedPointAmt,
              active: true,
              grantedBy: 'admin',
              createdAt: now,
            })
          );
        }

        await Promise.all([
          ...ops,
          pushUserNotification(env, cid, {
            type: 'vip_grant',
            title: chId ? 'Bạn vừa được cấp VIP chương' : 'Bạn vừa được cấp VIP trọn bộ',
            body: `${String(title || sid)}${chId ? ` · Chương ${chId}` : ''}${withPoints ? ' (có cộng điểm tích lũy)' : ''}`,
            url: chId ? `/read/${sid}/${chId}` : `/story/${sid}`,
          }),
        ]);
        if (withPoints) {
          await Promise.all([syncCustomerPointIndex(env, cid), purgeRankingCache()]).catch(() => {});
        }
        return json({ ok: true, grantPoints: withPoints, pointAmount: withPoints ? resolvedPointAmt : 0 });
      }

      if (path === '/api/admin/vip/revoke' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { customerId, storyId, chapterId } = await request.json().catch(() => ({}));
        const cid = String(customerId || '').trim();
        const sid = String(storyId || '').trim();
        const chId = String(chapterId || '').trim();
        if (!cid || !sid) return json({ error: 'Thiếu ID khách hàng hoặc ID truyện' }, 400);

        const safeCid = encodeURIComponent(cid);
        const safeSid = encodeURIComponent(sid);
        const grantsRaw = await fbGet(env, `/meowVipPointGrants/${safeCid}`).catch(() => ({}));
        const now = Date.now();
        const ops = [];

        if (chId) {
          ops.push(
            fbDelete(env, `/customers/${safeCid}/chapterVip/${safeSid}/${encodeURIComponent(chId)}`),
            fbDelete(env, `/meowPurchases/${safeCid}/${encodeURIComponent(`chap_${sid}_${chId}`)}`)
          );
        } else {
          ops.push(
            fbDelete(env, `/customers/${safeCid}/books/${safeSid}`),
            fbDelete(env, `/meowPurchases/${safeCid}/${encodeURIComponent(`full_${sid}`)}`)
          );
        }

        Object.entries(grantsRaw || {}).forEach(([gKey, g]) => {
          if (!g || g.active !== true) return;
          const matchStory = String(g.storyId || '') === sid;
          const matchTarget = chId ? String(g.chapterId || '') === chId : !g.chapterId || g.type === 'full';
          if (matchStory && matchTarget) {
            ops.push(
              fbPatch(env, `/meowVipPointGrants/${safeCid}/${encodeURIComponent(gKey)}`, {
                active: false,
                revokedAt: now,
              }).catch(() => {})
            );
          }
        });

        await Promise.all(ops);
        await Promise.all([syncCustomerPointIndex(env, cid), purgeRankingCache()]).catch(() => {});
        return json({ ok: true });
      }

      if (path === '/api/admin/wallet/adjust' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { customerId, delta, note, proxyDeposit } = await request.json().catch(() => ({}));
        const cid = String(customerId || '').trim();
        const diff = Number(delta);
        if (!cid || !Number.isFinite(diff) || diff === 0) {
          return json({ error: 'ID khách hoặc số tiền điều chỉnh không hợp lệ' }, 400);
        }

        const safeCid = encodeURIComponent(cid);
        const isProxy = Boolean(proxyDeposit) && diff > 0;
        const now = Date.now();
        const cleanNote = String(note || '').trim();
        let oldBal = 0;
        let newBal = 0;
        await fbUpdateAtomic(env, `/meowWallet/${safeCid}`, (walletRaw) => {
          const base = walletRaw && typeof walletRaw === 'object' ? { ...walletRaw } : {};
          oldBal = getWalletBalance(walletRaw);
          newBal = Math.max(0, oldBal + diff);
          return { ...base, balance: newBal, updatedAt: now };
        });

        await Promise.all([
          fbPost(
            env,
            `/meowWalletTransactions/${safeCid}`,
            isProxy
              ? {
                  type: 'deposit',
                  source: 'admin_proxy',
                  proxyDeposit: true,
                  customerId: cid,
                  amount: diff,
                  note: cleanNote || 'Admin nạp tiền hộ',
                  createdAt: now,
                }
              : {
                  type: 'admin_adjust',
                  source: 'admin_adjust',
                  proxyDeposit: false,
                  customerId: cid,
                  amount: diff,
                  note: cleanNote || (diff > 0 ? 'Admin cộng xu (không tích điểm)' : 'Admin trừ xu'),
                  createdAt: now,
                }
          ),
          diff > 0
            ? pushUserNotification(env, cid, {
                type: isProxy ? 'admin_proxy' : 'admin_adjust',
                title: isProxy ? 'Admin vừa nạp hộ cho bạn' : 'Ví Meow vừa được cộng xu',
                body: `+${diff.toLocaleString('vi-VN')}đ${cleanNote ? ` · ${cleanNote}` : ''}`,
                url: '/wallet?tab=history',
              })
            : Promise.resolve(),
        ]);
        if (isProxy) {
          await Promise.all([syncCustomerPointIndex(env, cid), purgeRankingCache()]).catch(() => {});
        }
        return json({ ok: true, oldBal, balance: newBal, delta: diff, proxyDeposit: isProxy });
      }

      if (path === '/api/admin/banner/save' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { items } = await request.json().catch(() => ({}));
        const list = (Array.isArray(items) ? items : []).slice(0, 5).map((b, idx) => ({
          id: String(b.id || ''),
          storyId: String(b.id || ''),
          title: String(b.title || ''),
          author: String(b.author || ''),
          cover: String(b.cover || ''),
          status: String(b.status || 'ĐANG RA'),
          tags: Array.isArray(b.tags) ? b.tags : [],
          order: idx + 1,
        }));
        await fbPut(env, '/featuredBanner', list);
        await purgeHomeCache();
        return json({ ok: true, count: list.length });
      }

      if (path === '/api/admin/tags/save' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { tags } = await request.json().catch(() => ({}));
        const list = Array.from(
          new Set(
            (Array.isArray(tags) ? tags : [])
              .map((t) => String(t || '').trim().slice(0, 40))
              .filter(Boolean)
          )
        );
        await fbPut(env, '/settings/tags', list);
        await purgeHomeCache();
        return json({ ok: true, tags: list });
      }

      if (path === '/api/admin/system/save' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const body = await request.json().catch(() => ({}));
        const ops = [];

        if (body.assets && typeof body.assets === 'object') {
          const cleanAssets = {};
          for (const k of ['header', 'login', 'footer', 'appIcon']) {
            if (typeof body.assets[k] === 'string') {
              const v = body.assets[k].trim();
              if (!isValidWebpOrUrl(v)) {
                return json({ error: 'Ảnh logo tải lên phải ở định dạng WebP.' }, 400);
              }
              cleanAssets[k] = v;
            }
          }
          if (Object.keys(cleanAssets).length > 0) {
            ops.push(fbPatch(env, '/miniMeowAdminConfig/assets', cleanAssets));
          }
        }
        if (body.checkinRewards && typeof body.checkinRewards === 'object') {
          ops.push(fbPut(env, '/miniMeowAdminConfig/checkinRewards', body.checkinRewards));
        }
        if (body.role && body.role.customerId) {
          const rCid = encodeURIComponent(String(body.role.customerId).trim());
          const rVal = String(body.role.role || '').trim().toLowerCase();
          if (rVal) {
            ops.push(fbPut(env, `/meowChat/roles/${rCid}`, { role: rVal, updatedAt: Date.now() }));
          } else {
            ops.push(fbDelete(env, `/meowChat/roles/${rCid}`));
          }
        }
        if (body.roomLock && body.roomLock.roomId) {
          const rid = encodeURIComponent(String(body.roomLock.roomId).trim());
          ops.push(fbPut(env, `/meowChat/rooms/${rid}/locked`, Boolean(body.roomLock.locked)));
        }

        await Promise.all(ops);
        await Promise.all([purgeHomeCache(), purgeSiteIconCache()]);
        return json({ ok: true });
      }

      if (path === '/api/admin/editor/save' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const body = await request.json().catch(() => ({}));
        const cid = String(body.customerId || '').trim();
        if (!cid) return json({ error: 'Vui lòng nhập ID khách hàng.' }, 400);
        const safeCid = encodeURIComponent(cid);
        const [cust, existing] = await Promise.all([
          fbGet(env, `/customers/${safeCid}`).catch(() => null),
          fbGet(env, `/meowEditors/${safeCid}`).catch(() => null),
        ]);
        if (!cust) return json({ error: `Không tìm thấy tài khoản "${cid}".` }, 404);

        const active = body.active !== false;
        if (!active) {
          await Promise.all([
            fbDelete(env, `/meowEditors/${safeCid}`),
            fbGet(env, `/meowChat/roles/${safeCid}`)
              .then((r) => (String(r?.role || '').toLowerCase() === 'editor' ? fbDelete(env, `/meowChat/roles/${safeCid}`) : null))
              .catch(() => null),
          ]);
          await purgeHomeCache();
          return json({ ok: true, active: false });
        }

        const nextProfile = {
          id: cid,
          name: String(body.name || existing?.name || cust.name || cust.displayName || cid).trim(),
          avatar: String(cust.profileAvatar || existing?.avatar || ''),
          bio: String(body.bio ?? existing?.bio ?? '').trim().slice(0, 600),
          active: true,
          totalDonate: Number(existing?.totalDonate) || 0,
          updatedAt: Date.now(),
        };
        const curRole = await fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null);
        const curRoleStr = String(curRole?.role || '').toLowerCase();
        await Promise.all([
          fbPut(env, `/meowEditors/${safeCid}`, nextProfile),
          curRoleStr === 'admin' || curRoleStr === 'owner'
            ? Promise.resolve()
            : fbPut(env, `/meowChat/roles/${safeCid}`, { role: 'editor', updatedAt: Date.now() }),
        ]);
        await purgeHomeCache();
        return json({ ok: true, editor: nextProfile });
      }

      if (path === '/api/editor/profile' && request.method === 'POST') {
        const actor = await resolveEditorActor(request, env);
        if (!actor || actor.isAdmin || !actor.editorCid) {
          return json({ error: 'Bạn chưa được phân quyền Nhà edit.' }, 403);
        }
        const body = await request.json().catch(() => ({}));
        const safeCid = encodeURIComponent(actor.editorCid);
        const [cust, existing] = await Promise.all([
          fbGet(env, `/customers/${safeCid}`).catch(() => null),
          fbGet(env, `/meowEditors/${safeCid}`).catch(() => null),
        ]);
        const nextName = String(body.name || existing?.name || cust?.name || actor.editorCid).trim().slice(0, 45);
        const nextBio = String(body.bio ?? existing?.bio ?? '').trim().slice(0, 600);
        const nextProfile = {
          id: actor.editorCid,
          name: nextName,
          avatar: String(cust?.profileAvatar || existing?.avatar || ''),
          bio: nextBio,
          active: true,
          totalDonate: Number(existing?.totalDonate) || 0,
          updatedAt: Date.now(),
        };
        await fbPut(env, `/meowEditors/${safeCid}`, nextProfile);
        await purgeHomeCache();
        return json({ ok: true, editor: nextProfile });
      }

      if (path === '/api/admin/bgm' && request.method === 'POST') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const { url: bgmUrl } = await request.json().catch(() => ({}));
        await fbPut(env, '/miniMeowAdminConfig/bgm', {
          url: String(bgmUrl || '').trim(),
          updatedAt: Date.now(),
        });
        return json({ ok: true });
      }

      if (path === '/api/chapter/read' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const sid = String(body.storyId || '').trim();
        const chId = String(body.chapterId || '').trim();
        if (!sid || !chId) return json({ error: 'Thiếu thông tin truyện hoặc chương.' }, 400);

        const safeSid = encodeURIComponent(sid);
        const safeChId = encodeURIComponent(chId);
        const ch = await fbGet(env, `/stories/${safeSid}/chapters/${safeChId}`);
        if (!ch) return json({ error: 'Không tìm thấy chương.' }, 404);

        const price = extractChapterPrice(ch);
        const reqPts = extractChapterRequiredPoints(ch);
        const isUnpublished = extractChapterVip(ch, price, reqPts) && price <= 0 && reqPts <= 0;
        const isVip = extractChapterVip(ch, price, reqPts);
        if (isVip) {
          const cid = await resolveCidValue(request, env, body.customerId);
          if (!cid) {
            return json(
              {
                error: isUnpublished ? 'Chương này chưa được xuất bản.' : 'Vui lòng đăng nhập để đọc chương VIP.',
                locked: true,
                unpublished: isUnpublished,
              },
              403
            );
          }
          const safeCid = encodeURIComponent(cid);
          const [bookVal, chapVal, purchases, roleRaw, storyInfo] = await Promise.all([
            fbGet(env, `/customers/${safeCid}/books/${safeSid}`).catch(() => null),
            fbGet(env, `/customers/${safeCid}/chapterVip/${safeSid}/${safeChId}`).catch(() => null),
            fbGet(env, `/meowPurchases/${safeCid}`).catch(() => ({})),
            fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null),
            fbGet(env, `/stories/${safeSid}/info`).catch(() => null),
          ]);
          const role = String(roleRaw?.role || '').toLowerCase();
          const isStaff = role === 'admin' || role === 'owner' || String(storyInfo?.uploaderId || '') === cid;
          if (isUnpublished) {
            if (!isStaff) {
              return json({ error: 'Chương này chưa được xuất bản.', locked: true, unpublished: true }, 403);
            }
          } else {
            const hasFull = Boolean(bookVal || purchases?.[`full_${sid}`]);
            const hasChap = Boolean(chapVal || purchases?.[`chap_${sid}_${chId}`]);

            let hasPoints = false;
            if (!isStaff && !hasFull && !hasChap && reqPts > 0) {
              const [txRaw, vipGrants] = await Promise.all([
                fbGet(env, `/meowWalletTransactions/${safeCid}`).catch(() => ({})),
                fbGet(env, `/meowVipPointGrants/${safeCid}`).catch(() => ({})),
              ]);
              const eligible = computeCustomerEligibleAmount(txRaw, vipGrants);
              hasPoints = Math.floor(eligible / 100000) >= reqPts;
            }

            if (!isStaff && !hasFull && !hasChap && !hasPoints) {
              return json({ error: 'Chương VIP chưa được mở khóa.', locked: true }, 403);
            }
          }
        }

        return json({
          ok: true,
          chapter: {
            ...ch,
            views: Number(ch.views || 0) || 0,
            wordCount: Number(ch.wordCount || ch.words || ch.word_count || 0) || 0,
            updatedAt: Number(ch.updatedAt || ch.createdAt || 0) || 0,
          },
        });
      }

      if (path === '/api/admin/dashboard' && request.method === 'GET') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const [vouchersRaw, topupsRaw, assets, checkinRewards, announcements, customersRaw, wallets, editorsRaw, purchasesRaw, rolesRaw] = await Promise.all([
          fbGet(env, '/meowVouchers').catch(() => ({})),
          fbGet(env, '/meowTopupRequests').catch(() => ({})),
          fbGet(env, '/miniMeowAdminConfig/assets').catch(() => ({})),
          fbGet(env, '/miniMeowAdminConfig/checkinRewards').catch(() => null),
          fbGet(env, '/meowAnnouncements').catch(() => ({})),
          fbGet(env, '/customers').catch(() => ({})),
          fbGet(env, '/meowWallet').catch(() => ({})),
          fbGet(env, '/meowEditors').catch(() => ({})),
          fbGet(env, '/meowPurchases').catch(() => ({})),
          fbGet(env, '/meowChat/roles').catch(() => ({})),
        ]);

        const vouchers = {};
        Object.entries(vouchersRaw || {})
          .sort(([, a], [, b]) => (Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0))
          .slice(0, 60)
          .forEach(([k, v]) => {
            vouchers[k] = v;
          });

        const topups = {};
        Object.entries(topupsRaw || {})
          .sort(([, a], [, b]) => (Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0))
          .slice(0, 40)
          .forEach(([k, v], idx) => {
            const isPending = !v?.status || v.status === 'pending';
            topups[k] =
              v && typeof v === 'object'
                ? {
                    ...v,
                    billImage: isPending || idx < 20 ? v.billImage || '' : '',
                  }
                : v;
          });

        const customers = {};
        Object.entries(customersRaw || {}).forEach(([id, c]) => {
          if (!c || typeof c !== 'object') return;
          const booksObj = c.books && typeof c.books === 'object' ? c.books : {};
          const chapVipObj = c.chapterVip && typeof c.chapterVip === 'object' ? c.chapterVip : {};
          const purObj = purchasesRaw?.[id] && typeof purchasesRaw[id] === 'object' ? purchasesRaw[id] : {};
          const booksCount = Object.values(booksObj).filter(Boolean).length;
          let chapVipCount = 0;
          Object.values(chapVipObj).forEach((stChaps) => {
            if (stChaps && typeof stChaps === 'object') {
              chapVipCount += Object.values(stChaps).filter(Boolean).length;
            }
          });
          customers[id] = {
            name: c.name || c.displayName || id,
            displayName: c.displayName || c.name || id,
            email: c.email || c.mail || '',
            booksCount,
            chapVipCount,
            purchasesCount: Object.keys(purObj).length,
          };
        });

        return json({
          ok: true,
          vouchers,
          topups,
          assets: assets || {},
          checkinRewards: checkinRewards || null,
          announcements: announcements || {},
          customers,
          wallets: wallets || {},
          editors: editorsRaw || {},
          roles: rolesRaw || {},
        });
      }

      if (path === '/api/admin/customer/purchases' && request.method === 'GET') {
        if (!(await isAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
        const cid = String(url.searchParams.get('customerId') || '').trim();
        if (!cid) return json({ error: 'Thiếu customerId' }, 400);
        const safeCid = encodeURIComponent(cid);
        const [booksRaw, chapVipRaw, purchasesRaw, catalogRaw] = await Promise.all([
          fbGet(env, `/customers/${safeCid}/books`).catch(() => ({})),
          fbGet(env, `/customers/${safeCid}/chapterVip`).catch(() => ({})),
          fbGet(env, `/meowPurchases/${safeCid}`).catch(() => ({})),
          fbGet(env, '/storyCatalog').catch(() => ({})),
        ]);

        const storyTitleMap = {};
        Object.entries(catalogRaw || {}).forEach(([sid, val]) => {
          const info = val?.info && typeof val.info === 'object' ? val.info : val || {};
          storyTitleMap[sid] = String(info.title || info.name || sid);
        });

        const fullBooks = Object.entries(booksRaw || {})
          .filter(([, v]) => Boolean(v))
          .map(([sid]) => ({
            storyId: sid,
            title: storyTitleMap[sid] || sid,
          }));

        const chapterVips = Object.entries(chapVipRaw || {})
          .map(([sid, chMap]) => {
            const chapterIds = Object.entries(chMap || {})
              .filter(([, v]) => Boolean(v))
              .map(([chId]) => chId)
              .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            return {
              storyId: sid,
              title: storyTitleMap[sid] || sid,
              chapterIds,
            };
          })
          .filter((x) => x.chapterIds.length > 0);

        const purchases = Object.entries(purchasesRaw || {})
          .map(([id, v]) => ({
            id,
            storyId: String(v?.storyId || ''),
            title: String(v?.title || storyTitleMap[v?.storyId] || v?.storyId || ''),
            chapterId: String(v?.chapterId || ''),
            chapterTitle: String(v?.chapterTitle || ''),
            type: String(v?.type || (v?.chapterId ? 'chapter' : 'full')),
            price: Number(v?.price ?? v?.amount ?? 0) || 0,
            createdAt: Number(v?.createdAt || 0) || 0,
            source: String(v?.source || ''),
          }))
          .sort((a, b) => b.createdAt - a.createdAt);

        return json({
          ok: true,
          customerId: cid,
          fullBooks,
          chapterVips,
          purchases,
        });
      }

      if (path === '/api/public/site-icon' && request.method === 'GET') {
        const typeParam = url.searchParams.get('type');
        const iconType = typeParam === 'app' ? 'app' : typeParam === 'login' ? 'login' : 'header';
        const assets = await fbGet(env, '/miniMeowAdminConfig/assets').catch(() => ({}));
        const chosen = String(
          (iconType === 'app'
            ? assets?.appIcon
            : iconType === 'login'
              ? assets?.login
              : assets?.header) ||
            assets?.header ||
            assets?.login ||
            assets?.appIcon ||
            DEFAULT_SITE_LOGO_URL
        ).trim();

        if (chosen.startsWith('data:image/')) {
          const match = chosen.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
          if (match) {
            const mime = match[1];
            const rawStr = atob(match[2]);
            const bytes = new Uint8Array(rawStr.length);
            for (let i = 0; i < rawStr.length; i++) bytes[i] = rawStr.charCodeAt(i);
            return new Response(bytes, {
              status: 200,
              headers: {
                'Content-Type': mime,
                'Cache-Control': 'public, max-age=60, s-maxage=60',
                'Access-Control-Allow-Origin': '*',
              },
            });
          }
        }

        const targetUrl = chosen.startsWith('https://') || chosen.startsWith('http://') ? chosen : DEFAULT_SITE_LOGO_URL;
        try {
          const upstream = await fetch(targetUrl, {
            cf: { cacheTtl: 60, cacheEverything: true },
          });
          if (upstream.ok) {
            const cType = upstream.headers.get('Content-Type') || 'image/webp';
            return new Response(upstream.body, {
              status: 200,
              headers: {
                'Content-Type': cType,
                'Cache-Control': 'public, max-age=60, s-maxage=60',
                'Access-Control-Allow-Origin': '*',
              },
            });
          }
        } catch {}
        return Response.redirect(targetUrl, 302);
      }

      if (path === '/api/public/home' && request.method === 'GET') {
        return withEdgeCache('/api/public/home/v3', ctx, 60, async () => {
          const [banner, tags, catalog, custShallow, editorsRaw, assetsRaw] = await Promise.all([
            fbGet(env, '/featuredBanner').catch(() => []),
            fbGet(env, '/settings/tags').catch(() => []),
            fbGet(env, '/storyCatalog').catch(() => ({})),
            fbGet(env, '/customers?shallow=true').catch(() => ({})),
            fbGet(env, '/meowEditors').catch(() => ({})),
            fbGet(env, '/miniMeowAdminConfig/assets').catch(() => ({})),
          ]);
          const accountsCount = custShallow && typeof custShallow === 'object' ? Object.keys(custShallow).length : 0;
          const editors = Object.values(editorsRaw || {}).filter((e) => e && e.active !== false);
          const normTags = (raw) => {
            if (Array.isArray(raw)) return raw.filter(Boolean).map(String);
            if (raw && typeof raw === 'object') return Object.values(raw).filter(Boolean).map(String);
            if (typeof raw === 'string') return raw.split(/[,·|]/).map((x) => x.trim()).filter(Boolean);
            return [];
          };
          const normStatus = (raw) => (/full|hoàn|hoan|complete/i.test(String(raw || '')) ? 'FULL' : 'ĐANG RA');
          const recentChapters = [];
          const stories = Object.entries(catalog || {}).map(([id, val]) => {
            const info = val?.info && typeof val.info === 'object' ? { ...val.info, ...val } : val || {};
            const chObj = val?.chapters || {};
            const chEntries = Array.isArray(chObj)
              ? chObj.map((c, idx) => [String(idx), c]).filter(([, c]) => c)
              : Object.entries(chObj).filter(([, c]) => c);
            let totalViews = 0;
            let totalWords = 0;
            const storyTitle = info.title || info.name || info.storyName || id;
            const storyCover = info.cover || info.coverUrl || info.image || '';
            chEntries.forEach(([cid, c]) => {
              totalViews += Number(c?.views) || 0;
              totalWords += Number(c?.wordCount || c?.words || 0) || 0;
              const chTime = Number(c?.updatedAt || c?.createdAt || 0);
              const chPrice = extractChapterPrice(c);
              const chPts = extractChapterRequiredPoints(c);
              const isUnpublished = extractChapterVip(c, chPrice, chPts) && chPrice <= 0 && chPts <= 0;
              if (chTime > 0 && !isUnpublished) {
                recentChapters.push({
                  storyId: id,
                  storyTitle,
                  cover: storyCover,
                  chapterId: cid,
                  chapterTitle: c.title || c.name || `Chương ${cid}`,
                  updatedAt: chTime,
                });
              }
            });
            if (totalWords === 0) {
              totalWords = Number(info.totalWords || info.wordCount || info.words || 0) || 0;
            }
            return {
              id,
              title: storyTitle,
              author: info.author || info.authorName || '',
              uploaderId: String(info.uploaderId || ''),
              uploaderName: String(info.uploaderName || ''),
              cover: storyCover,
              status: normStatus(info.status || info.state),
              tags: normTags(info.tags || info.genre || info.categories),
              fullPrice: Number(info.fullPrice ?? info.price ?? 0) || 0,
              summary: String(info.summary || info.synopsis || info.description || '').trim(),
              chaptersCount: chEntries.length,
              totalViews,
              totalWords,
              createdAt: Number(info.createdAt || info.updatedAt || 0),
              updatedAt: Number(info.updatedAt || info.createdAt || 0),
            };
          });
          recentChapters.sort((a, b) => b.updatedAt - a.updatedAt);
          return {
            ok: true,
            banner: banner || [],
            tags: tags || [],
            stories,
            recentChapters: recentChapters.slice(0, 40),
            accountsCount,
            editors,
            assets: assetsRaw && typeof assetsRaw === 'object' ? assetsRaw : {},
          };
        });
      }

      if (path === '/api/public/recent-comments' && request.method === 'GET') {
        return withEdgeCache('/api/public/recent-comments/v2', ctx, 120, async () => {
          const [raw, readerRaw, custRaw] = await Promise.all([
            fbGet(env, '/meowStoryComments').catch(() => ({})),
            fbGet(env, '/readerCommunity').catch(() => ({})),
            fbGet(env, '/customers').catch(() => ({})),
          ]);
          const avatarByUid = new Map();
          Object.entries(custRaw || {}).forEach(([uid, c]) => {
            if (c && typeof c === 'object' && (c.profileAvatar || c.avatar)) {
              avatarByUid.set(String(uid), String(c.profileAvatar || c.avatar));
            }
          });
          const rows = [];
          Object.entries(raw || {}).forEach(([storyIdKey, cmts]) => {
            const storyId = safeDecode(storyIdKey);
            Object.entries(cmts || {}).forEach(([id, c]) => {
              const txt = String(c?.text || c?.comment || '').trim();
              if (!txt) return;
              const replies = Object.entries(c?.replies || {})
                .filter(([, r]) => r && typeof r.text === 'string' && r.text.trim())
                .sort((a, b) => Number(a[1].createdAt || a[1].at || 0) - Number(b[1].createdAt || b[1].at || 0))
                .map(([rid, r]) => ({
                  id: rid,
                  author: String(r.name || r.username || 'Độc giả'),
                  avatar: String(r.avatar || avatarByUid.get(String(r.customerId || '')) || ''),
                  text: String(r.text || '').trim(),
                  createdAt: Number(r.createdAt || r.at) || 0,
                }));
              let latestAt = Number(c?.createdAt || c?.at) || 0;
              if (replies.length > 0) {
                latestAt = Math.max(latestAt, ...replies.map((x) => x.createdAt));
              }
              rows.push({
                id,
                type: 'story',
                storyId,
                chapterId: '',
                paraKey: '',
                author: String(c?.name || c?.customerName || 'Độc giả'),
                avatar: String(c?.avatar || avatarByUid.get(String(c?.customerId || '')) || ''),
                text: txt,
                replies,
                createdAt: latestAt,
              });
            });
          });
          Object.entries(readerRaw || {}).forEach(([storyIdKey, chaps]) => {
            const storyId = safeDecode(storyIdKey);
            Object.entries(chaps || {}).forEach(([chapKey, chapNode]) => {
              const chapterId = safeDecode(chapKey);
              Object.entries(chapNode?.threads || {}).forEach(([rawParaKey, items]) => {
                const normPara = normalizeParaThreadKey(rawParaKey);
                const isChap = normPara === 'chapter';
                Object.entries(items || {}).forEach(([id, c]) => {
                  const txt = String(c?.text || '').trim();
                  if (!txt) return;
                  rows.push({
                    id: `rc_${chapKey}_${rawParaKey}_${id}`,
                    type: isChap ? 'chapter' : 'paragraph',
                    storyId,
                    chapterId,
                    paraKey: isChap ? '' : normPara,
                    author: String(c?.name || 'Độc giả'),
                    avatar: String(c?.avatar || avatarByUid.get(String(c?.uid || '')) || ''),
                    text: txt,
                    replies: [],
                    createdAt: Number(c?.at || c?.createdAt) || 0,
                  });
                });
              });
            });
          });
          rows.sort((a, b) => b.createdAt - a.createdAt);
          return { ok: true, comments: rows.slice(0, 120) };
        });
      }

      if (path === '/api/public/story-words' && request.method === 'GET') {
        const storyId = String(url.searchParams.get('storyId') || '').trim();
        if (!storyId) return json({ error: 'Thiếu storyId' }, 400);
        return withEdgeCache(`/api/public/story-words?storyId=${encodeURIComponent(storyId)}`, ctx, 300, async () => {
          const safeSid = encodeURIComponent(storyId);
          const [rawChaps, catChaps] = await Promise.all([
            fbGet(env, `/stories/${safeSid}/chapters`).catch(() => ({})),
            fbGet(env, `/storyCatalog/${safeSid}/chapters`).catch(() => ({})),
          ]);
          const wordCounts = {};
          const backfillPatch = {};
          Object.entries(rawChaps || {}).forEach(([chId, ch]) => {
            if (!ch || typeof ch !== 'object') return;
            const plain = String(ch.content || ch.text || ch.body || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/gi, ' ')
              .trim();
            const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
            wordCounts[chId] = words;
            if (words > 0 && (Number(catChaps?.[chId]?.wordCount) || 0) <= 0) {
              backfillPatch[`${chId}/wordCount`] = words;
            }
          });
          if (Object.keys(backfillPatch).length > 0 && ctx?.waitUntil) {
            ctx.waitUntil(
              fbPatch(env, `/storyCatalog/${safeSid}/chapters`, backfillPatch)
                .then(() => purgeHomeCache(ctx, env))
                .catch(() => {})
            );
          }
          return { ok: true, wordCounts };
        });
      }

      if (path === '/api/public/ranking' && request.method === 'GET') {
        return withEdgeCache('/api/public/ranking/v2', ctx, 120, async () => {
          const indexedRaw = await fbGet(env, '/meowPointsIndex').catch(() => null);
          const indexedEntries =
            indexedRaw && typeof indexedRaw === 'object' ? Object.values(indexedRaw).filter((x) => x && x.id) : [];

          if (indexedEntries.length > 0) {
            indexedEntries.sort(
              (a, b) => (Number(b.points) || 0) - (Number(a.points) || 0) || (Number(b.eligibleAmount) || 0) - (Number(a.eligibleAmount) || 0)
            );
            const list = indexedEntries.slice(0, 30).map((r) => ({
              id: r.id,
              name: r.name || r.id,
              avatar: r.avatar || '',
              points: Number(r.points) || 0,
            }));
            return { ok: true, ranking: list, source: 'index' };
          }

          const [custRaw, txRaw, vipRaw] = await Promise.all([
            fbGet(env, '/customers').catch(() => ({})),
            fbGet(env, '/meowWalletTransactions').catch(() => ({})),
            fbGet(env, '/meowVipPointGrants').catch(() => ({})),
          ]);
          const totals = new Map();
          const addTx = (cid, t) => {
            if (!cid || !isPointEligibleTx(t)) return;
            totals.set(cid, (totals.get(cid) || 0) + Number(t.amount || 0));
          };
          Object.entries(txRaw || {}).forEach(([key, val]) => {
            if (!val || typeof val !== 'object') return;
            if (typeof val.customerId === 'string' || typeof val.amount === 'number' || typeof val.type === 'string') {
              addTx(String(val.customerId || '').trim(), val);
              return;
            }
            Object.values(val).forEach((t) => addTx(key, t));
          });
          const indexBackfill = {};
          const now = Date.now();
          const rows = Object.entries(custRaw || {}).map(([id, c]) => {
            const obj = c && typeof c === 'object' ? c : {};
            const grants = vipRaw?.[id] && typeof vipRaw[id] === 'object' ? vipRaw[id] : {};
            const eligible = (totals.get(id) || 0) + computeCustomerEligibleAmount(null, grants);
            const points = Math.floor(eligible / 100000);
            const entry = {
              id,
              name: obj.name || obj.displayName || id,
              avatar: obj.profileAvatar || '',
              points,
              eligibleAmount: eligible,
              updatedAt: now,
            };
            if (eligible > 0) indexBackfill[encodeURIComponent(id)] = entry;
            return {
              id,
              name: entry.name,
              avatar: entry.avatar,
              points,
              _eligible: eligible,
            };
          });
          if (Object.keys(indexBackfill).length > 0) {
            const writeIndex = fbPut(env, '/meowPointsIndex', indexBackfill).catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(writeIndex);
            else await writeIndex;
          }
          rows.sort((a, b) => b.points - a.points || b._eligible - a._eligible);
          const list = rows.slice(0, 30).map(({ _eligible, ...rest }) => rest);
          return { ok: true, ranking: list };
        });
      }

      if (path === '/api/customer/me' && request.method === 'GET') {
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        if (!cid) {
          return json({
            books: {},
            chapterVip: {},
            follows: {},
            purchases: {},
            readingHistory: {},
            staffRole: '',
            earnedPoints: 0,
            availablePoints: 0,
            eligibleAmount: 0,
          });
        }
        const safeCid = encodeURIComponent(cid);
        const [books, chapterVip, follows, purchases, readingHistory, roleRaw, editorRaw, walletRaw, txRaw, vipGrants] = await Promise.all([
          fbGet(env, `/customers/${safeCid}/books`).catch(() => ({})),
          fbGet(env, `/customers/${safeCid}/chapterVip`).catch(() => ({})),
          fbGet(env, `/meowFollows/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowPurchases/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowReadingHistory/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null),
          fbGet(env, `/meowEditors/${safeCid}`).catch(() => null),
          fbGet(env, `/meowWallet/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowWalletTransactions/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowVipPointGrants/${safeCid}`).catch(() => ({})),
        ]);
        const eligibleAmount = computeCustomerEligibleAmount(txRaw, vipGrants);
        const earnedPoints = Math.floor(eligibleAmount / 100000);
        const redeemed = Number(walletRaw?.pointsRedeemedV2 || 0);
        const availablePoints = Math.max(0, earnedPoints - redeemed);
        const r = String(roleRaw?.role || '').toLowerCase();
        const staffRole = r === 'admin' || r === 'owner' ? r : '';
        const isEditor = Boolean(editorRaw?.active === true || r === 'editor');
        return json({
          books: books || {},
          chapterVip: chapterVip || {},
          follows: follows || {},
          purchases: purchases || {},
          readingHistory: readingHistory || {},
          staffRole,
          isEditor,
          editorProfile: isEditor ? editorRaw || { id: cid, name: cid, bio: '' } : null,
          earnedPoints,
          availablePoints,
          eligibleAmount,
        });
      }

      if (path === '/api/customer/wallet-extra' && request.method === 'GET') {
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        if (!cid) return json({ transactions: [], purchases: [] });
        const safeCid = encodeURIComponent(cid);
        const [txRaw, purRaw] = await Promise.all([
          fbGet(env, `/meowWalletTransactions/${safeCid}`).catch(() => ({})),
          fbGet(env, `/meowPurchases/${safeCid}`).catch(() => ({})),
        ]);
        const transactions = Object.entries(txRaw || {})
          .map(([id, v]) => ({ id, ...(v || {}) }))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        const purchases = Object.entries(purRaw || {}).map(([id, v]) => ({
          id,
          ...(typeof v === 'object' ? v : { value: v }),
        }));
        return json({ transactions, purchases });
      }

      if (path === '/api/customer/notifications' && request.method === 'GET') {
        const authRes = await resolveCustomerId(request, env);
        if (authRes.error) return json({ ok: true, notifications: [] });
        const raw = await fbGet(env, `/meowUserNotifications/${encodeURIComponent(authRes.cid)}`).catch(() => ({}));
        const list = Object.entries(raw || {})
          .filter(([, v]) => v && typeof v === 'object')
          .map(([id, v]) => ({ id, ...v }))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
          .slice(0, 30);
        return json({ ok: true, notifications: list });
      }

      if (path === '/api/customer/notifications/read' && request.method === 'POST') {
        const authRes = await resolveCustomerId(request, env);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const body = await request.json().catch(() => ({}));
        const safeCid = encodeURIComponent(authRes.cid);
        const targetId = String(body.id || '').trim();
        if (targetId) {
          await fbPatch(env, `/meowUserNotifications/${safeCid}/${encodeURIComponent(targetId)}`, { read: true }).catch(() => {});
        } else {
          const raw = await fbGet(env, `/meowUserNotifications/${safeCid}`).catch(() => ({}));
          await Promise.all(
            Object.entries(raw || {})
              .filter(([, v]) => v && !v.read)
              .map(([k]) => fbPatch(env, `/meowUserNotifications/${safeCid}/${encodeURIComponent(k)}`, { read: true }).catch(() => {}))
          );
        }
        return json({ ok: true });
      }

      if (path === '/api/customer/reading-history' && request.method === 'DELETE') {
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        if (!cid) return json({ error: 'Unauthorized' }, 401);
        await fbDelete(env, `/meowReadingHistory/${encodeURIComponent(cid)}`);
        return json({ ok: true });
      }

      if (path === '/api/story/follow' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const cid = await resolveCidValue(request, env, body.customerId);
        const sid = String(body.storyId || '').trim();
        if (!cid || !sid) return json({ error: 'Thiếu thông tin theo dõi.' }, 400);
        const p = `/meowFollows/${encodeURIComponent(cid)}/${encodeURIComponent(sid)}`;
        if (body.shouldFollow) {
          await fbPut(env, p, { followed: true, storyId: sid, followedAt: Date.now() });
        } else {
          await fbDelete(env, p);
        }
        return json({ ok: true });
      }

      if (path === '/api/story/comment' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const rl = await checkRateLimit(request, env, 'comment_post', 10, 60, cid);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Bạn bình luận hơi nhanh, chờ một chút rồi gửi tiếp nhé.');
        }
        const human = await requireHumanProof(request, env, body.turnstileToken);
        if (!human.ok) return json({ error: human.error }, 403);
        const sid = String(body.storyId || '').trim();
        const text = String(body.text || '').trim();
        if (!sid || !text) return json({ error: 'Thiếu nội dung bình luận.' }, 400);
        const cust = await fbGet(env, `/customers/${encodeURIComponent(cid)}`).catch(() => null);
        const res = await fbPost(env, `/meowStoryComments/${encodeURIComponent(sid)}`, {
          customerId: cid,
          name: String(cust?.displayName || cust?.name || body.author || 'Độc giả').slice(0, 80),
          avatar: String(cust?.profileAvatar || '').slice(0, 200000),
          text: text.slice(0, 2000),
          createdAt: Date.now(),
        });
        await purgeCommentsCache().catch(() => {});
        return json({ ok: true, name: res?.name || '' });
      }

      if (path === '/api/story/reply' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const rl = await checkRateLimit(request, env, 'comment_post', 10, 60, cid);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Bạn trả lời hơi nhanh, chờ một chút rồi gửi tiếp nhé.');
        }
        const human = await requireHumanProof(request, env, body.turnstileToken);
        if (!human.ok) return json({ error: human.error }, 403);
        const sid = String(body.storyId || '').trim();
        const commentId = String(body.commentId || '').trim();
        const text = String(body.text || '').trim();
        if (!sid || !commentId || !text) return json({ error: 'Thiếu nội dung trả lời.' }, 400);
        const cust = await fbGet(env, `/customers/${encodeURIComponent(cid)}`).catch(() => null);
        const replyAuthorName = String(cust?.displayName || cust?.name || body.author || 'Độc giả').slice(0, 80);
        const [res, parentCmt] = await Promise.all([
          fbPost(
            env,
            `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(commentId)}/replies`,
            {
              customerId: cid,
              name: replyAuthorName,
              avatar: String(cust?.profileAvatar || '').slice(0, 200000),
              text: text.slice(0, 2000),
              createdAt: Date.now(),
            }
          ),
          fbGet(env, `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(commentId)}`).catch(() => null),
        ]);
        if (parentCmt?.customerId && String(parentCmt.customerId) !== String(cid)) {
          await pushUserNotification(env, parentCmt.customerId, {
            type: 'comment_reply',
            title: `${replyAuthorName} đã trả lời bình luận của bạn`,
            body: text.slice(0, 120),
            url: `/story/${sid}`,
          });
        }
        await purgeCommentsCache().catch(() => {});
        return json({ ok: true, name: res?.name || '' });
      }

      if (path === '/api/story/comment' && request.method === 'DELETE') {
        const body = await request.json().catch(() => ({}));
        const sid = String(body.storyId || '').trim();
        const commentId = String(body.commentId || '').trim();
        if (!sid || !commentId) return json({ error: 'Thiếu thông tin bình luận.' }, 400);
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          const cid = await resolveCidValue(request, env, body.customerId);
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const safeCid = encodeURIComponent(cid);
          const [roleRaw, commentRaw] = await Promise.all([
            fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null),
            fbGet(env, `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(commentId)}`).catch(() => null),
          ]);
          const r = String(roleRaw?.role || '').toLowerCase();
          const isStaff = r === 'admin' || r === 'owner';
          if (!isStaff && String(commentRaw?.customerId || '') !== String(cid)) {
            return json({ error: 'Không có quyền xóa bình luận này.' }, 403);
          }
        }
        await fbDelete(env, `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(commentId)}`);
        await purgeCommentsCache().catch(() => {});
        return json({ ok: true });
      }

      if (path === '/api/story/reply' && request.method === 'DELETE') {
        const body = await request.json().catch(() => ({}));
        const sid = String(body.storyId || '').trim();
        const commentId = String(body.commentId || '').trim();
        const replyId = String(body.replyId || '').trim();
        if (!sid || !commentId || !replyId) return json({ error: 'Thiếu thông tin trả lời cần xóa.' }, 400);
        const replyPath = `/meowStoryComments/${encodeURIComponent(sid)}/${encodeURIComponent(commentId)}/replies/${encodeURIComponent(replyId)}`;
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          const cid = await resolveCidValue(request, env);
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const [roleRaw, replyRaw] = await Promise.all([
            fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null),
            fbGet(env, replyPath).catch(() => null),
          ]);
          const r = String(roleRaw?.role || '').toLowerCase();
          const isStaff = r === 'admin' || r === 'owner';
          if (!isStaff && String(replyRaw?.customerId || '') !== String(cid)) {
            return json({ error: 'Không có quyền xóa câu trả lời này.' }, 403);
          }
        }
        await fbDelete(env, replyPath);
        await purgeCommentsCache().catch(() => {});
        return json({ ok: true });
      }

      if (path === '/api/chapter/community' && request.method === 'GET') {
        const sid = String(url.searchParams.get('storyId') || '').trim();
        const chId = String(url.searchParams.get('chapterId') || '').trim();
        if (!sid || !chId) return json({ error: 'Thiếu storyId hoặc chapterId.' }, 400);
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        const safeSid = meowSafeKey(sid);
        const safeChId = meowSafeKey(chId);
        const encSid = encodeURIComponent(sid);
        const encChId = encodeURIComponent(chId);
        const [primary, fallback] = await Promise.all([
          fbGet(env, `/readerCommunity/${safeSid}/${safeChId}`).catch(() => null),
          safeSid !== encSid || safeChId !== encChId
            ? fbGet(env, `/readerCommunity/${encSid}/${encChId}`).catch(() => null)
            : Promise.resolve(null),
        ]);
        const likesMap = {
          ...(fallback?.likes && typeof fallback.likes === 'object' ? fallback.likes : {}),
          ...(primary?.likes && typeof primary.likes === 'object' ? primary.likes : {}),
        };
        const uidKey = cid ? meowSafeKey(cid) : '';
        const liked = Boolean(cid && (likesMap[uidKey] || likesMap[encodeURIComponent(cid)] || likesMap[cid]));
        const mergedRawThreads = {};
        [fallback?.threads, primary?.threads].forEach((src) => {
          Object.entries(src || {}).forEach(([rawKey, list]) => {
            const normKey = normalizeParaThreadKey(rawKey);
            if (!mergedRawThreads[normKey]) mergedRawThreads[normKey] = [];
            Object.entries(list || {}).forEach(([id, v]) => {
              if (!v || typeof v.text !== 'string' || !v.text.trim()) return;
              mergedRawThreads[normKey].push({
                id,
                rawThreadKey: rawKey,
                uid: String(v.uid || ''),
                name: String(v.name || 'Độc giả'),
                text: String(v.text || ''),
                avatar: String(v.avatar || ''),
                replyTo: String(v.replyTo || ''),
                at: Number(v.at) || 0,
              });
            });
          });
        });

        const missingAvatarUids = new Set();
        Object.values(mergedRawThreads).forEach((arr) => {
          arr.forEach((it) => {
            if (!it.avatar && it.uid) missingAvatarUids.add(it.uid);
          });
        });
        const avatarLookup = new Map();
        if (missingAvatarUids.size > 0) {
          await Promise.all(
            Array.from(missingAvatarUids)
              .slice(0, 30)
              .map(async (uid) => {
                const av = await fbGet(env, `/customers/${encodeURIComponent(uid)}/profileAvatar`).catch(() => '');
                if (av) avatarLookup.set(uid, String(av));
              })
          );
        }

        const threads = {};
        Object.entries(mergedRawThreads).forEach(([pKey, arr]) => {
          arr.sort((a, b) => a.at - b.at);
          const deduped = [];
          const recent = new Map();
          for (const it of arr) {
            const sig = `${it.uid}|${it.text.trim()}|${it.replyTo}`;
            const prevAt = recent.get(sig);
            if (prevAt !== undefined && Math.abs(it.at - prevAt) <= 5000) continue;
            recent.set(sig, it.at);
            deduped.push({
              ...it,
              avatar: it.avatar || avatarLookup.get(it.uid) || '',
            });
          }
          if (deduped.length > 0) threads[pKey] = deduped;
        });

        return json({
          ok: true,
          likesCount: Object.keys(likesMap).length,
          liked,
          threads,
        });
      }

      if (path === '/api/chapter/like' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const sid = String(body.storyId || '').trim();
        const chId = String(body.chapterId || '').trim();
        if (!sid || !chId) return json({ error: 'Thiếu storyId hoặc chapterId.' }, 400);
        const basePath = `/readerCommunity/${meowSafeKey(sid)}/${meowSafeKey(chId)}/likes`;
        const likesRaw = (await fbGet(env, basePath).catch(() => ({}))) || {};
        const uKey = meowSafeKey(cid);
        const existingKey = likesRaw[uKey] ? uKey : likesRaw[encodeURIComponent(cid)] ? encodeURIComponent(cid) : likesRaw[cid] ? cid : '';
        let liked = false;
        if (existingKey) {
          await fbDelete(env, `${basePath}/${encodeURIComponent(existingKey)}`);
          delete likesRaw[existingKey];
        } else {
          await fbPut(env, `${basePath}/${encodeURIComponent(uKey)}`, true);
          likesRaw[uKey] = true;
          liked = true;
        }
        return json({ ok: true, liked, likesCount: Object.keys(likesRaw).length });
      }

      if (path === '/api/chapter/comment' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const rl = await checkRateLimit(request, env, 'comment_post', 10, 60, cid);
        if (!rl.allowed) {
          return rateLimitResponse(rl.retryAfter, 'Bạn bình luận hơi nhanh, chờ một chút rồi gửi tiếp nhé.');
        }
        const human = await requireHumanProof(request, env, body.turnstileToken);
        if (!human.ok) return json({ error: human.error }, 403);
        const sid = String(body.storyId || '').trim();
        const chId = String(body.chapterId || '').trim();
        const paraKey = String(body.paraKey ?? 'chapter').trim();
        const text = String(body.text || '').trim();
        const replyTo = String(body.replyTo || '').trim();
        if (!sid || !chId || !paraKey || !text) {
          return json({ error: 'Thiếu nội dung bình luận.' }, 400);
        }
        const cust = await fbGet(env, `/customers/${encodeURIComponent(cid)}`).catch(() => null);
        const item = {
          uid: cid,
          name: String(cust?.displayName || cust?.name || body.author || cid).slice(0, 60),
          avatar: String(cust?.profileAvatar || '').slice(0, 200000),
          text: text.slice(0, 1000),
          at: Date.now(),
        };
        if (replyTo) item.replyTo = replyTo;
        const targetPath = `/readerCommunity/${meowSafeKey(sid)}/${meowSafeKey(chId)}/threads/${meowSafeKey(paraKey)}`;
        const res = await fbPost(env, targetPath, item);
        if (replyTo) {
          const parentItem = await fbGet(env, `${targetPath}/${encodeURIComponent(replyTo)}`).catch(() => null);
          if (parentItem?.uid && String(parentItem.uid) !== String(cid)) {
            await pushUserNotification(env, parentItem.uid, {
              type: 'chapter_reply',
              title: `${item.name} đã trả lời bình luận của bạn`,
              body: item.text.slice(0, 120),
              url: paraKey === 'chapter' ? `/read/${sid}/${chId}` : `/read/${sid}/${chId}?para=${encodeURIComponent(paraKey)}`,
            });
          }
        }
        await purgeCommentsCache().catch(() => {});
        return json({ ok: true, id: res?.name || String(item.at), item: { id: res?.name || String(item.at), ...item } });
      }

      if (path === '/api/chapter/comment' && request.method === 'DELETE') {
        const body = await request.json().catch(() => ({}));
        const sid = String(body.storyId || '').trim();
        const chId = String(body.chapterId || '').trim();
        const paraKey = String(body.rawThreadKey || body.paraKey || 'chapter').trim();
        const commentId = String(body.commentId || '').trim();
        if (!sid || !chId || !paraKey || !commentId) {
          return json({ error: 'Thiếu thông tin bình luận cần xóa.' }, 400);
        }
        const safeSid = meowSafeKey(sid);
        const safeChId = meowSafeKey(chId);
        const candidateKeys = Array.from(
          new Set([
            paraKey,
            normalizeParaThreadKey(paraKey),
            ...(/^\d+$/.test(normalizeParaThreadKey(paraKey))
              ? [`paragraph:${normalizeParaThreadKey(paraKey)}`, `paragraph_${normalizeParaThreadKey(paraKey)}`]
              : []),
          ])
        );
        let foundThreadPath = `/readerCommunity/${safeSid}/${safeChId}/threads/${meowSafeKey(paraKey)}`;
        let existing = null;
        for (const k of candidateKeys) {
          const tp = `/readerCommunity/${safeSid}/${safeChId}/threads/${meowSafeKey(k)}`;
          const rec = await fbGet(env, `${tp}/${encodeURIComponent(commentId)}`).catch(() => null);
          if (rec) {
            foundThreadPath = tp;
            existing = rec;
            break;
          }
        }
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          const cid = await resolveCidValue(request, env, body.customerId);
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const roleRaw = await fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null);
          const r = String(roleRaw?.role || '').toLowerCase();
          const isStaff = r === 'admin' || r === 'owner';
          if (!isStaff && String(existing?.uid || '') !== String(cid)) {
            return json({ error: 'Bạn chỉ có thể xóa bình luận của chính mình.' }, 403);
          }
        }
        await fbDelete(env, `${foundThreadPath}/${encodeURIComponent(commentId)}`);
        await purgeCommentsCache().catch(() => {});
        return json({ ok: true });
      }

      if (path === '/api/story/reaction' && request.method === 'POST') {
        const rl = await checkRateLimit(request, env, 'story_reaction', 20, 60);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfter);
        const body = await request.json().catch(() => ({}));
        const human = await requireHumanProof(request, env, body.turnstileToken);
        if (!human.ok) return json({ error: human.error }, 403);
        const sid = String(body.storyId || '').trim();
        const emoji = String(body.emoji || '').trim().slice(0, 16);
        if (!sid || !emoji) return json({ error: 'Thiếu cảm xúc.' }, 400);
        const cid = await resolveCidValue(request, env, body.userKey);
        const ipHash = cid ? '' : await getClientIpHash(request);
        const userKey = cid || `guest_${ipHash}`;
        await fbPut(
          env,
          `/meowStoryReactions/${encodeURIComponent(sid)}/${encodeURIComponent(userKey)}`,
          { emoji, updatedAt: Date.now() }
        );
        return json({ ok: true });
      }

      if (path === '/api/chat/send' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const cid = await resolveCidValue(request, env, body.customerId);
        const room = String(body.room || '').trim();
        const txt = String(body.text || '').trim();
        const img = String(body.image || '').trim();
        if (!cid) return json({ error: 'Vui lòng đăng ký hoặc đăng nhập để gửi tin nhắn.' }, 401);
        if (!room || (!txt && !img)) return json({ error: 'Thiếu thông tin tin nhắn.' }, 400);
        if (!isValidWebpOrUrl(img)) {
          return json({ error: 'Ảnh gửi chat phải ở định dạng WebP.' }, 400);
        }
        const safeCid = encodeURIComponent(cid);
        const [roomData, roleRaw, custData, rateRaw] = await Promise.all([
          fbGet(env, `/meowChat/rooms/${encodeURIComponent(room)}`).catch(() => null),
          fbGet(env, `/meowChat/roles/${safeCid}`).catch(() => null),
          fbGet(env, `/customers/${safeCid}`).catch(() => null),
          fbGet(env, `/meowChat/rateLimit/${safeCid}`).catch(() => null),
        ]);
        const r = String(roleRaw?.role || '').toLowerCase();
        const isStaff = r === 'admin' || r === 'owner';
        if (roomData?.locked && !isStaff) {
          return json({ error: 'Phòng chat đang bị khóa.' }, 403);
        }
        const now = Date.now();
        if (!isStaff && now - Number(rateRaw?.lastAt || 0) < 1500) {
          return json({ error: 'Bạn nhắn hơi nhanh, chờ một chút rồi gửi tiếp nhé.' }, 429);
        }
        const payload = {
          uid: cid,
          customerId: cid,
          name: custData?.name || custData?.displayName || String(body.name || 'Khách'),
          text: txt.slice(0, 1500),
          image: img,
          replyId: String(body.replyId || ''),
          replyText: String(body.replyText || '').slice(0, 300),
          at: now,
          createdAt: now,
        };
        const [res] = await Promise.all([
          fbPost(env, `/meowChat/messages/${encodeURIComponent(room)}`, payload),
          fbPut(env, `/meowChat/rateLimit/${safeCid}`, { lastAt: now }).catch(() => {}),
        ]);
        return json({ ok: true, id: res?.name || String(now), payload });
      }

      if (path === '/api/chat/like' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const cid = await resolveCidValue(request, env, body.customerId);
        const sourcePath = String(body.sourcePath || '').trim();
        const msgId = String(body.messageId || '').trim();
        if (!cid || !sourcePath || !msgId) return json({ error: 'Thiếu thông tin.' }, 400);
        const safeSrc = sourcePath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
        const p = `/meowChat/messages/${safeSrc}/${encodeURIComponent(msgId)}/likes/${encodeURIComponent(cid)}`;
        if (body.liked) {
          await Promise.all([
            fbDelete(env, p).catch(() => {}),
            fbDelete(env, `/meowChat/messages/${safeSrc}/${encodeURIComponent(msgId)}/hearts/${encodeURIComponent(cid)}`).catch(() => {}),
          ]);
        } else {
          await fbPut(env, p, true);
        }
        return json({ ok: true });
      }

      if (path === '/api/chat/edit' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const sourcePath = String(body.sourcePath || '').trim();
        const msgId = String(body.messageId || '').trim();
        const text = String(body.text || '').trim().slice(0, 1500);
        if (!sourcePath || !msgId) return json({ error: 'Thiếu thông tin tin nhắn.' }, 400);
        const safeSrc = sourcePath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
        const msgPath = `/meowChat/messages/${safeSrc}/${encodeURIComponent(msgId)}`;
        const existing = await fbGet(env, msgPath).catch(() => null);
        if (!existing) return json({ error: 'Không tìm thấy tin nhắn.' }, 404);
        if (String(existing.uid || existing.customerId || '') !== cid) {
          return json({ error: 'Bạn chỉ được sửa tin nhắn của mình.' }, 403);
        }
        if (!text && !existing.image) {
          return json({ error: 'Tin nhắn không được để trống.' }, 400);
        }
        const editedAt = Date.now();
        await fbPatch(env, msgPath, { text, editedAt });
        return json({ ok: true, text, editedAt });
      }

      if (path === '/api/chat/message' && request.method === 'DELETE') {
        const body = await request.json().catch(() => ({}));
        const sourcePath = String(body.sourcePath || '').trim();
        const msgId = String(body.messageId || '').trim();
        if (!sourcePath || !msgId) return json({ error: 'Thiếu thông tin tin nhắn.' }, 400);
        const safeSrc = sourcePath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
        const msgPath = `/meowChat/messages/${safeSrc}/${encodeURIComponent(msgId)}`;
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          const cid = await resolveCidValue(request, env, body.customerId);
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const [roleRaw, existing] = await Promise.all([
            fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null),
            fbGet(env, msgPath).catch(() => null),
          ]);
          const r = String(roleRaw?.role || '').toLowerCase();
          const isStaff = r === 'admin' || r === 'owner';
          if (!isStaff && String(existing?.uid || existing?.customerId || '') !== cid) {
            return json({ error: 'Bạn không có quyền xóa tin nhắn này.' }, 403);
          }
        }
        await fbDelete(env, msgPath);
        return json({ ok: true });
      }

      if (path === '/api/chat/react' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const authRes = await resolveCustomerId(request, env, body.customerId);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const cid = authRes.cid;
        const sourcePath = String(body.sourcePath || '').trim();
        const msgId = String(body.messageId || '').trim();
        const emoji = String(body.emoji || '').trim().slice(0, 12);
        if (!sourcePath || !msgId || !emoji) return json({ error: 'Thiếu thông tin cảm xúc.' }, 400);
        const safeSrc = sourcePath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
        const reactPath = `/meowChat/messages/${safeSrc}/${encodeURIComponent(msgId)}/reactions`;
        const current = (await fbGet(env, reactPath).catch(() => ({}))) || {};
        const key = encodeURIComponent(cid);
        if (current[key] === emoji) {
          await fbDelete(env, `${reactPath}/${encodeURIComponent(key)}`);
          delete current[key];
        } else {
          await fbPut(env, `${reactPath}/${encodeURIComponent(key)}`, emoji);
          current[key] = emoji;
        }
        return json({ ok: true, reactions: current });
      }

      if (path === '/api/chat/room' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const cid = await resolveCidValue(request, env, body.customerId);
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const roleRaw = await fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null);
          const r = String(roleRaw?.role || '').toLowerCase();
          if (r !== 'admin' && r !== 'owner') {
            return json({ error: 'Chỉ Admin hoặc Chủ phòng được thêm phòng chat.' }, 403);
          }
        }
        const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 55);
        if (!name) return json({ error: 'Vui lòng nhập tên phòng.' }, 400);
        const id = meowRoomSlug(name);
        if (!id || id === 'general') {
          return json({ error: 'Tên phòng không hợp lệ hoặc đã dành riêng.' }, 400);
        }
        const existing = await fbGet(env, `/meowChat/rooms/${encodeURIComponent(id)}`).catch(() => null);
        if (existing) {
          return json({ ok: true, alreadyExists: true, room: { id, name: existing.name || name, locked: Boolean(existing.locked) } });
        }
        const roomPayload = {
          name,
          locked: false,
          createdBy: cid || 'admin',
          createdAt: Date.now(),
        };
        await fbPut(env, `/meowChat/rooms/${encodeURIComponent(id)}`, roomPayload);
        return json({ ok: true, room: { id, name, locked: false } });
      }

      if (path === '/api/chat/room-lock' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const cid = await resolveCidValue(request, env, body.customerId);
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const roleRaw = await fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null);
          const r = String(roleRaw?.role || '').toLowerCase();
          if (r !== 'admin' && r !== 'owner') {
            return json({ error: 'Chỉ Admin hoặc Chủ phòng được khóa phòng.' }, 403);
          }
        }
        const roomId = String(body.roomId || '').trim();
        if (!roomId) return json({ error: 'Thiếu ID phòng chat.' }, 400);
        const nextLocked = Boolean(body.locked);
        await fbPatch(env, `/meowChat/rooms/${encodeURIComponent(roomId)}`, {
          locked: nextLocked,
          ...(roomId === 'general' ? { name: 'Phòng chung' } : {}),
        });
        return json({ ok: true, roomId, locked: nextLocked });
      }

      if (path === '/api/chat/room' && request.method === 'DELETE') {
        const body = await request.json().catch(() => ({}));
        const roomId = String(body.roomId || '').trim();
        if (!roomId || roomId === 'general') {
          return json({ error: 'Không thể xóa phòng chung.' }, 400);
        }
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          const cid = await resolveCidValue(request, env);
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const roleRaw = await fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null);
          const r = String(roleRaw?.role || '').toLowerCase();
          if (r !== 'admin' && r !== 'owner') {
            return json({ error: 'Chỉ Admin hoặc Chủ phòng được xóa phòng chat.' }, 403);
          }
        }
        await fbDelete(env, `/meowChat/rooms/${encodeURIComponent(roomId)}`);
        return json({ ok: true, roomId });
      }

      if (path === '/api/minigames' && request.method === 'GET') {
        const authRes = await resolveCustomerId(request, env);
        if (authRes.error) return json({ ok: true, miniGames: {} });
        const data = await fbGet(env, `/users/${encodeURIComponent(authRes.cid)}/miniGames`).catch(() => ({}));
        return json({ ok: true, miniGames: data && typeof data === 'object' ? data : {} });
      }

      if (path === '/api/minigames' && request.method === 'POST') {
        const authRes = await resolveCustomerId(request, env);
        if (authRes.error) return json({ error: authRes.error }, authRes.status);
        const body = await request.json().catch(() => ({}));
        const game = String(body.game || '').trim();
        if (!['snake', 'plane', 'match'].includes(game)) {
          return json({ error: 'Trò chơi không hợp lệ.' }, 400);
        }
        const payload = body.data && typeof body.data === 'object' ? { ...body.data, updatedAt: Date.now() } : null;
        if (!payload) return json({ error: 'Thiếu dữ liệu lưu game.' }, 400);
        await fbPut(env, `/users/${encodeURIComponent(authRes.cid)}/miniGames/${game}`, payload);
        return json({ ok: true });
      }

      if (path === '/api/chat/pin' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const cid = await resolveCidValue(request, env, body.customerId);
        const sourcePath = String(body.sourcePath || '').trim();
        const msgId = String(body.messageId || '').trim();
        if (!sourcePath || !msgId) return json({ error: 'Thiếu thông tin.' }, 400);
        const isAdmin = await isAuthorized(request, env);
        if (!isAdmin) {
          if (!cid) return json({ error: 'Unauthorized' }, 401);
          const roleRaw = await fbGet(env, `/meowChat/roles/${encodeURIComponent(cid)}`).catch(() => null);
          const r = String(roleRaw?.role || '').toLowerCase();
          if (r !== 'admin' && r !== 'owner') return json({ error: 'Forbidden' }, 403);
        }
        const safeSrc = sourcePath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
        await fbPut(
          env,
          `/meowChat/messages/${safeSrc}/${encodeURIComponent(msgId)}/pinned`,
          Boolean(body.pinned)
        );
        return json({ ok: true });
      }

      if (path === '/api/customer/wallet' && request.method === 'GET') {
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        if (!cid) return json({ ok: true, balance: 0, profile: null });
        const safeCid = encodeURIComponent(cid);
        const [data, cust] = await Promise.all([
          fbGet(env, `/meowWallet/${safeCid}`).catch(() => null),
          fbGet(env, `/customers/${safeCid}`).catch(() => null),
        ]);
        const val = typeof data === 'number' ? data : Number(data?.balance || data?.amount || 0);
        const profile = cust
          ? {
              id: String(cust.id || cid),
              name: cust.name || cust.displayName || cid,
              mail: cust.mail || cust.email || '',
              profileAvatar: cust.profileAvatar || '',
            }
          : null;
        return json({ ok: true, balance: Number.isFinite(val) ? val : 0, profile });
      }

      if (path === '/api/admin/chapter' && request.method === 'GET') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const sid = String(url.searchParams.get('storyId') || '').trim();
        const chId = String(url.searchParams.get('chapterId') || '').trim();
        if (!sid || !chId) return json({ error: 'Thiếu storyId hoặc chapterId' }, 400);
        const access = await canActorManageStory(env, actor, sid);
        if (!access.ok) return json({ error: access.error }, access.status);
        const ch = await fbGet(env, `/stories/${encodeURIComponent(sid)}/chapters/${encodeURIComponent(chId)}`).catch(() => null);
        if (!ch) return json({ ok: true, chapter: null });
        const resolvedPrice = extractChapterPrice(ch);
        const resolvedPts = extractChapterRequiredPoints(ch);
        return json({
          ok: true,
          chapter: {
            ...ch,
            price: resolvedPrice,
            requiredPoints: resolvedPts,
            vip: extractChapterVip(ch, resolvedPrice, resolvedPts),
          },
        });
      }

      if (path === '/api/admin/chapters/export' && request.method === 'GET') {
        const actor = await resolveEditorActor(request, env);
        if (!actor) return json({ error: 'Unauthorized' }, 401);
        const sid = String(url.searchParams.get('storyId') || '').trim();
        if (!sid) return json({ error: 'Thiếu storyId' }, 400);
        const access = await canActorManageStory(env, actor, sid);
        if (!access.ok) return json({ error: access.error }, access.status);

        const safeSid = encodeURIComponent(sid);
        const [infoRaw, chaptersRaw] = await Promise.all([
          fbGet(env, `/stories/${safeSid}/info`).catch(() => null),
          fbGet(env, `/stories/${safeSid}/chapters`).catch(() => null),
        ]);
        const entries = Array.isArray(chaptersRaw)
          ? chaptersRaw.map((c, idx) => [String(idx), c]).filter(([, c]) => c)
          : Object.entries(chaptersRaw || {}).filter(([, c]) => c);

        const numExtract = (idStr) => {
          const m = String(idStr || '').match(/\d+(?:\.\d+)?/);
          return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER;
        };
        const list = entries
          .map(([cid, c]) => {
            const p = extractChapterPrice(c);
            const pts = extractChapterRequiredPoints(c);
            return {
              id: cid,
              title: String(c?.title || c?.name || `Chương ${cid}`),
              vip: extractChapterVip(c, p, pts),
              price: p,
              requiredPoints: pts,
              content: String(c?.content || c?.text || ''),
              updatedAt: Number(c?.updatedAt || c?.createdAt || 0) || 0,
            };
          })
          .sort((a, b) => {
            const na = numExtract(a.id);
            const nb = numExtract(b.id);
            if (na !== nb) return na - nb;
            return String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
          });

        return json({
          ok: true,
          story: {
            id: sid,
            title: String(infoRaw?.title || infoRaw?.name || sid),
            author: String(infoRaw?.author || infoRaw?.authorName || ''),
            summary: String(infoRaw?.summary || infoRaw?.description || ''),
          },
          chapters: list,
        });
      }

      if (path === '/api/checkin/status' && request.method === 'GET') {
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        const safeCid = cid ? encodeURIComponent(cid).replace(/\./g, '%2E') : '';
        const legacyCid = cid ? encodeURIComponent(cid) : '';
        const { today } = getVnDateParts();
        const [rewards, rawRecord] = await Promise.all([
          fbGet(env, '/miniMeowAdminConfig/checkinRewards').catch(() => null),
          safeCid
            ? fbGet(env, `/meowDailyCheckin/${safeCid}`)
                .then(async (val) => {
                  if (val || safeCid === legacyCid) return val;
                  return fbGet(env, `/meowDailyCheckin/${legacyCid}`).catch(() => null);
                })
                .catch(() => null)
            : Promise.resolve(null),
        ]);
        let record = rawRecord || null;
        if (record && typeof record === 'object') {
          const rawCount = Number(record.count);
          const legacyDaysCount =
            record.days && typeof record.days === 'object' ? Object.keys(record.days).length : 0;
          const normalizedCount =
            Number.isFinite(rawCount) && rawCount > 0 ? rawCount : legacyDaysCount;
          record = {
            ...record,
            count: normalizedCount,
            lastDate: String(record.lastDate || ''),
            days: record.days && typeof record.days === 'object' ? record.days : {},
          };
        }
        return json({ ok: true, today, rewards: rewards || null, record });
      }

      if (path === '/api/web-settings' && request.method === 'GET') {
        const cid = await resolveCidValue(request, env, url.searchParams.get('customerId'));
        if (!cid) return json({ ok: true, settings: null });
        const safeKey = encodeURIComponent(cid).replace(/\./g, '%2E');
        const settings = await fbGet(env, `/miniMeowWebSettings/${safeKey}`).catch(() => null);
        return json({ ok: true, settings: settings || null });
      }

      if (path === '/api/media/upload' && request.method === 'POST') {
        const rl = await checkRateLimit(request, env, 'media_upload', 12, 60);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfter, 'Bạn tải ảnh quá nhanh, vui lòng đợi một lát.');
        const body = await readBody(request);
        const dataUrl = String(body.dataUrl || '').trim();
        if (!dataUrl.startsWith('data:image/webp;base64,')) {
          return json({ error: 'Ảnh phải được chuyển sang định dạng WebP trước khi lưu.' }, 400);
        }
        const bytes = decodeWebpDataUrl(dataUrl);
        if (!bytes || bytes.byteLength === 0 || bytes.byteLength > 4 * 1024 * 1024) {
          return json({ error: 'Dung lượng ảnh không hợp lệ (tối đa 4 MB).' }, 400);
        }

        const bucket = env.R2_MEDIA || env.R2_BUCKET || null;
        const publicBase = String(env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
        if (!bucket || !publicBase) {
          return json({ ok: true, storedIn: 'inline', url: dataUrl, bytes: bytes.byteLength });
        }

        const actor = await resolveEditorActor(request, env);
        const isAdmin = Boolean(actor?.isAdmin);
        const isStoryUpload = body.folder === 'stories' || body.folder === 'covers';
        let effectiveCid = String(body.customerId || '').trim();
        if (!isAdmin) {
          if (isStoryUpload) {
            if (!actor) return json({ error: 'Bạn cần quyền Nhà edit để tải ảnh bìa truyện.' }, 403);
            effectiveCid = actor.editorCid;
            const targetId = String(body.itemId || '').trim();
            if (targetId && !targetId.startsWith('draft_')) {
              const existing = await fbGet(env, `/stories/${encodeURIComponent(targetId)}/info`).catch(() => null);
              if (existing && String(existing.uploaderId || '') !== actor.editorCid) {
                return json({ error: 'Bạn chỉ được đổi bìa truyện của mình.' }, 403);
              }
            }
          } else {
            const resolved = await resolveCustomerId(request, env, body.customerId);
            if (resolved.error || !resolved.cid) {
              return json({ error: resolved.error || 'Vui lòng đăng nhập để lưu ảnh.' }, resolved.status || 401);
            }
            effectiveCid = resolved.cid;
          }
        }

        const usedBytes = await getCachedR2UsedBytes(bucket, env);
        if (usedBytes + bytes.byteLength > R2_FREE_LIMIT_BYTES && !body.confirmOverQuota) {
          return json(
            {
              error: R2_OVER_QUOTA_MSG,
              code: 'R2_QUOTA_EXCEEDED',
              usedBytes,
              newBytes: bytes.byteLength,
              limitBytes: R2_FREE_LIMIT_BYTES,
            },
            409
          );
        }

        const { key, versioned } = buildR2ObjectKey({
          folder: body.folder,
          itemId: body.itemId,
          customerId: effectiveCid,
          room: body.room,
          isAdmin: isAdmin || Boolean(actor?.role === 'editor' && isStoryUpload),
        });
        await bucket.put(key, bytes, {
          httpMetadata: {
            contentType: 'image/webp',
            cacheControl: 'public, max-age=31536000',
          },
        });
        await fbPut(env, '/meowConfig/r2Usage', {
          bytes: usedBytes + bytes.byteLength,
          updatedAt: Date.now(),
        }).catch(() => {});
        const finalUrl = versioned ? `${publicBase}/${key}?v=${Date.now()}` : `${publicBase}/${key}`;
        return json({
          ok: true,
          storedIn: 'r2',
          url: finalUrl,
          key,
          bytes: bytes.byteLength,
        });
      }

      return json({ error: 'Not Found' }, 404);
    } catch (err) {
      return json({ error: err.message || 'Internal Error' }, 500);
    }
  },
};

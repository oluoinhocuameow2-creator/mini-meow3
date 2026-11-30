/**
 * Security helpers for Cloudflare Worker:
 * - Rate limiting via Cloudflare Edge Cache (by IP / user bucket)
 * - Cloudflare Turnstile verification & human-gate tokens
 * - Privacy-preserving IP hashing
 */

function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return '0.0.0.0';
}

export async function getClientIpHash(request) {
  const ip = getClientIp(request);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`meow_ip:${ip}`));
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Sliding/fixed-window rate limit backed by Cloudflare Edge Cache.
 * Returns { allowed: boolean, remaining: number, retryAfter: number }.
 */
export async function checkRateLimit(request, env, bucket, limit, windowSec, identityKey = '') {
  try {
    // Optional native Cloudflare Workers Rate Limiting binding if configured.
    if (env?.RATE_LIMITER && typeof env.RATE_LIMITER.limit === 'function') {
      const ipHash = await getClientIpHash(request);
      const { success } = await env.RATE_LIMITER.limit({ key: `${bucket}:${ipHash}:${identityKey}` });
      if (!success) return { allowed: false, remaining: 0, retryAfter: windowSec };
    }

    const cache = typeof caches !== 'undefined' ? caches.default : null;
    if (!cache) return { allowed: true, remaining: limit, retryAfter: 0 };

    const ipHash = await getClientIpHash(request);
    const slot = Math.floor(Date.now() / (windowSec * 1000));
    const safeBucket = encodeURIComponent(bucket);
    const safeId = encodeURIComponent(String(identityKey || '').slice(0, 64));
    const cacheKey = new Request(
      `https://rate-limit.local/${safeBucket}/${ipHash}/${safeId}/${slot}`,
      { method: 'GET' }
    );

    const hit = await cache.match(cacheKey);
    const current = hit ? Number(await hit.text()) || 0 : 0;
    if (current >= limit) {
      const elapsedSec = Math.floor((Date.now() % (windowSec * 1000)) / 1000);
      return { allowed: false, remaining: 0, retryAfter: Math.max(1, windowSec - elapsedSec) };
    }

    const next = current + 1;
    await cache
      .put(
        cacheKey,
        new Response(String(next), {
          status: 200,
          headers: { 'Cache-Control': `public, max-age=${windowSec}` },
        })
      )
      .catch(() => {});

    return { allowed: true, remaining: Math.max(0, limit - next), retryAfter: 0 };
  } catch {
    return { allowed: true, remaining: limit, retryAfter: 0 };
  }
}

export function isTurnstileConfigured(env) {
  return Boolean(String(env?.TURNSTILE_SITE_KEY || '').trim() && String(env?.TURNSTILE_SECRET_KEY || '').trim());
}

export async function verifyTurnstileToken(token, request, env) {
  const secret = String(env?.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    return { ok: true, skipped: true };
  }
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Vui lòng hoàn thành xác minh chống bot (Turnstile).' };
  }

  try {
    const formData = new URLSearchParams();
    formData.set('secret', secret);
    formData.set('response', cleanToken);
    const ip = getClientIp(request);
    if (ip && ip !== '0.0.0.0') formData.set('remoteip', ip);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!data?.success) {
      return { ok: false, error: 'Xác minh chống bot thất bại hoặc đã hết hạn, vui lòng thử lại.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ xác minh chống bot, vui lòng thử lại.' };
  }
}

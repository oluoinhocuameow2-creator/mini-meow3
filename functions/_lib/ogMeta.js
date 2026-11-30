const DB_URL =
  'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';
const FALLBACK_ICON =
  'https://mini-meow-api.oluoinhocuameow.workers.dev/api/public/site-icon';

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url, { cf: { cacheTtl: 60, cacheEverything: true } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function stripSummary(raw) {
  const clean = String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.length > 160 ? `${clean.slice(0, 157)}...` : clean;
}

export async function renderStoryOgResponse({ request, env, storyId, chapterId = '' }) {
  const indexUrl = new URL('/', request.url);
  const indexReq = new Request(indexUrl.toString(), {
    method: 'GET',
    headers: request.headers,
  });

  const safeSid = encodeURIComponent(String(storyId || '').trim());
  const safeCid = chapterId ? encodeURIComponent(String(chapterId).trim()) : '';

  const [assetRes, catInfo, storyInfo, chapInfo] = await Promise.all([
    env.ASSETS.fetch(indexReq),
    safeSid ? fetchJsonSafe(`${DB_URL}/storyCatalog/${safeSid}/info.json`) : Promise.resolve(null),
    safeSid ? fetchJsonSafe(`${DB_URL}/stories/${safeSid}/info.json`) : Promise.resolve(null),
    safeSid && safeCid
      ? fetchJsonSafe(`${DB_URL}/storyCatalog/${safeSid}/chapters/${safeCid}.json`)
      : Promise.resolve(null),
  ]);

  if (!assetRes || !assetRes.ok) {
    return assetRes;
  }

  const merged = {
    ...(storyInfo && typeof storyInfo === 'object' ? storyInfo : {}),
    ...(catInfo && typeof catInfo === 'object' ? catInfo : {}),
  };

  const storyTitle = String(merged.title || merged.name || storyId || 'Ổ Lười Nhỏ Của Meow').trim();
  const chapTitle = chapterId ? String(chapInfo?.title || `Chương ${chapterId}`).trim() : '';
  const ogTitle = chapTitle
    ? `${chapTitle} · ${storyTitle} — Ổ Lười Nhỏ Của Meow`
    : `${storyTitle} — Ổ Lười Nhỏ Của Meow`;

  const cleanSummary = stripSummary(merged.summary || merged.description || '');
  const ogDesc =
    cleanSummary ||
    (merged.author
      ? `Tác giả: ${merged.author} — Đọc ngay tại Ổ Lười Nhỏ Của Meow.`
      : 'Đọc truyện tại Ổ Lười Nhỏ Của Meow.');

  const rawCover = String(merged.cover || merged.coverUrl || merged.image || '').trim();
  const ogImage =
    rawCover.startsWith('https://') || rawCover.startsWith('http://') ? rawCover : FALLBACK_ICON;

  return new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(ogTitle);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', ogDesc);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', ogTitle);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', ogDesc);
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute('content', ogImage);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute('content', ogTitle);
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute('content', ogImage);
      },
    })
    .transform(assetRes);
}

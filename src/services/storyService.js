import { workerApi } from './api';

const DB =
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';

const CACHE_TTL_MS = 5 * 60 * 1000;
const ACCESS_CACHE_TTL_MS = 2 * 60 * 1000;
const SITE_ASSETS_STORAGE_KEY = 'mini_meow_site_assets_v1';
const HOME_SESSION_STORAGE_KEY = 'mini_meow_home_cache_v1';
const memoryCache = new Map();
const inflight = new Map();

function readHomeSessionCache() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(HOME_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || Date.now() - Number(parsed.time || 0) > CACHE_TTL_MS) {
      sessionStorage.removeItem(HOME_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeHomeSessionCache(data) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(HOME_SESSION_STORAGE_KEY, JSON.stringify({ time: Date.now(), data }));
  } catch {}
}

export function getCachedSiteAssets() {
  const memHome = getCached('home_data');
  if (memHome?.assets && typeof memHome.assets === 'object') {
    return { assets: memHome.assets, ready: true };
  }
  if (typeof window === 'undefined') return { assets: {}, ready: false };
  try {
    const raw = localStorage.getItem(SITE_ASSETS_STORAGE_KEY);
    if (!raw) return { assets: {}, ready: false };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return { assets: parsed, ready: true };
    }
  } catch {}
  return { assets: {}, ready: false };
}

function saveSiteAssetsCache(assets) {
  if (typeof window === 'undefined' || !assets || typeof assets !== 'object') return;
  try {
    localStorage.setItem(SITE_ASSETS_STORAGE_KEY, JSON.stringify(assets));
  } catch {}
}

function getCached(key, ttlMs = CACHE_TTL_MS) {
  const hit = memoryCache.get(key);
  if (hit) {
    if (Date.now() - hit.time > ttlMs) {
      memoryCache.delete(key);
    } else {
      return hit.data;
    }
  }
  if (key === 'home_data') {
    const sessionHit = readHomeSessionCache();
    if (sessionHit) {
      memoryCache.set(key, sessionHit);
      return sessionHit.data;
    }
  }
  return null;
}

export function getCachedSync(key) {
  return getCached(key, key.startsWith('customer_access_') ? ACCESS_CACHE_TTL_MS : CACHE_TTL_MS);
}

function setCached(key, data) {
  memoryCache.set(key, { time: Date.now(), data });
  if (key === 'home_data') {
    writeHomeSessionCache(data);
    if (data?.assets) saveSiteAssetsCache(data.assets);
  }
  return data;
}

export function clearStoryCache(prefix = '') {
  if (!prefix) {
    memoryCache.clear();
    if (typeof window !== 'undefined') {
      try { sessionStorage.removeItem(HOME_SESSION_STORAGE_KEY); } catch {}
    }
    return;
  }
  for (const k of memoryCache.keys()) {
    if (k.startsWith(prefix)) memoryCache.delete(k);
    if (prefix.startsWith('wallet_extra_') && k.startsWith('customer_access_')) {
      memoryCache.delete(k);
    }
  }
  if (prefix === 'home_data' && typeof window !== 'undefined') {
    try { sessionStorage.removeItem(HOME_SESSION_STORAGE_KEY); } catch {}
  }
}

async function getJson(path) {
  const res = await fetch(`${DB}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function normalizeStatus(raw) {
  const s = String(raw || '').toLowerCase();
  if (/full|hoàn|hoan|complete/.test(s)) return 'FULL';
  return 'ĐANG RA';
}

function normalizeTags(raw) {
  if (Array.isArray(raw)) return raw.filter(Boolean).map(String);
  if (raw && typeof raw === 'object') return Object.values(raw).filter(Boolean).map(String);
  if (typeof raw === 'string') return raw.split(/[,·|]/).map((x) => x.trim()).filter(Boolean);
  return [];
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

function extractChapterPrice(c) {
  if (!c || typeof c !== 'object') return 0;
  return parseChapterPrice(
    c.price ?? c.chapterPrice ?? c.cost ?? c.coinPrice ?? c.vipPrice ?? c.unlockPrice ?? 0
  );
}

function extractChapterVip(c, price, reqPts) {
  if (!c || typeof c !== 'object') return false;
  const rawVip = c.vip ?? c.isVip ?? c.isVIP ?? c.paid;
  const boolVip = rawVip === true || String(rawVip).toLowerCase() === 'true' || rawVip === 1;
  return Boolean(boolVip || price > 0 || reqPts > 0);
}

export async function fetchHomeData() {
  const key = 'home_data';
  const cached = getCached(key);
  if (cached) return cached;
  if (inflight.has(key)) return inflight.get(key);

  const req = (async () => {
    let bannerRaw = [];
    let tagsRaw = [];
    let catalogRaw = {};
    let accountsCount = 0;
    let editorsRaw = [];
    let assetsRaw = {};
    const edgeData = await workerApi.publicHome().catch(() => null);
    let edgeStories = null;
    let edgeRecentChapters = null;
    if (edgeData && edgeData.ok) {
      bannerRaw = edgeData.banner || [];
      tagsRaw = edgeData.tags || [];
      catalogRaw = edgeData.catalog || {};
      edgeStories = Array.isArray(edgeData.stories) ? edgeData.stories : null;
      edgeRecentChapters = Array.isArray(edgeData.recentChapters) ? edgeData.recentChapters : null;
      accountsCount = Number(edgeData.accountsCount) || 0;
      editorsRaw = Array.isArray(edgeData.editors) ? edgeData.editors : Object.values(edgeData.editors || {});
      assetsRaw = edgeData.assets && typeof edgeData.assets === 'object' ? edgeData.assets : {};
    } else {
      let edMap = {};
      [bannerRaw, tagsRaw, catalogRaw, edMap, assetsRaw] = await Promise.all([
        getJson('/featuredBanner.json').catch(() => []),
        getJson('/settings/tags.json').catch(() => []),
        getJson('/storyCatalog.json').catch(() => ({})),
        getJson('/meowEditors.json').catch(() => ({})),
        getJson('/miniMeowAdminConfig/assets.json').catch(() => ({})),
      ]);
      editorsRaw = Object.values(edMap || {});
    }
    const assets = {
      header: String(assetsRaw?.header || '').trim(),
      login: String(assetsRaw?.login || '').trim(),
      footer: String(assetsRaw?.footer || '').trim(),
    };
    const editors = (Array.isArray(editorsRaw) ? editorsRaw : Object.values(editorsRaw || {}))
      .filter((e) => e && e.id && e.active !== false)
      .map((e) => ({
        id: String(e.id),
        name: String(e.name || e.id),
        avatar: String(e.avatar || ''),
        bio: String(e.bio || ''),
        totalDonate: Number(e.totalDonate) || 0,
      }));

    const bannerList = (Array.isArray(bannerRaw) ? bannerRaw : Object.values(bannerRaw || {}))
      .filter((x) => x && typeof x === 'object')
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
      .slice(0, 5)
      .map((b, idx) => ({
        id: String(b.id || b.storyId || `banner-${idx}`),
        title: b.title || b.name || 'Truyện nổi bật',
        author: b.author || b.authorName || '',
        cover: b.cover || b.coverUrl || b.image || '',
        status: normalizeStatus(b.status || b.state),
        tags: normalizeTags(b.tags || b.genre),
        summary: String(b.summary || b.synopsis || b.description || '').trim(),
      }));

    const tags = normalizeTags(tagsRaw);

    const recentChapters = edgeRecentChapters ? [...edgeRecentChapters] : [];
    const stories = edgeStories
      ? edgeStories
      : Object.entries(catalogRaw || {}).map(([id, val]) => {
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
            const chPts = Number(c?.requiredPoints || c?.pointsRequired || c?.points || 0) || 0;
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
            status: normalizeStatus(info.status || info.state),
            tags: normalizeTags(info.tags || info.genre || info.categories),
            fullPrice: Number(info.fullPrice ?? info.price ?? 0) || 0,
            summary: String(info.summary || info.synopsis || info.description || '').trim(),
            chaptersCount: chEntries.length,
            totalViews,
            totalWords,
            createdAt: Number(info.createdAt || info.updatedAt || 0),
            updatedAt: Number(info.updatedAt || info.createdAt || 0),
          };
        });

    if (!edgeRecentChapters) {
      recentChapters.sort((a, b) => b.updatedAt - a.updatedAt);
    }

    const summaryByStoryId = Object.fromEntries(stories.map((s) => [s.id, s.summary]));
    const enrichedBanners = await Promise.all(
      bannerList.map(async (b) => {
        if (b.summary || summaryByStoryId[b.id]) {
          return { ...b, summary: b.summary || summaryByStoryId[b.id] };
        }
        const infoRaw = await getJson(`/stories/${encodeURIComponent(b.id)}/info.json`).catch(() => null);
        const fetchedSummary = String(infoRaw?.summary || infoRaw?.synopsis || infoRaw?.description || '').trim();
        return { ...b, summary: fetchedSummary };
      })
    );

    return setCached(key, { bannerList: enrichedBanners, tags, stories, accountsCount, editors, assets, recentChapters: recentChapters.slice(0, 40) });
  })().finally(() => inflight.delete(key));

  inflight.set(key, req);
  return req;
}

export async function fetchStoryDetail(storyId) {
  const key = `story_${storyId}`;
  const cached = getCached(key);
  if (cached) return cached;
  if (inflight.has(key)) return inflight.get(key);

  const req = (async () => {
    const [infoRaw, chaptersRaw] = await Promise.all([
      getJson(`/stories/${storyId}/info.json`).catch(() => null),
      getJson(`/storyCatalog/${storyId}/chapters.json`).catch(() => null),
    ]);

    const info = infoRaw || {};
    const entries = Array.isArray(chaptersRaw)
      ? chaptersRaw.map((c, idx) => [String(idx), c]).filter(([, c]) => c)
      : Object.entries(chaptersRaw || {}).filter(([, c]) => c);

    let chapters = entries.map(([cid, c]) => {
      const price = extractChapterPrice(c);
      const requiredPoints = Number(c.requiredPoints || c.pointsRequired || c.points) || 0;
      return {
        id: cid,
        title: c.title || c.name || `Chương ${cid}`,
        vip: extractChapterVip(c, price, requiredPoints),
        price,
        requiredPoints,
        wordCount: Number(c.wordCount ?? c.words ?? c.word_count ?? 0) || 0,
        views: Number(c.views) || 0,
        updatedAt: Number(c.updatedAt || c.createdAt || 0) || 0,
        endBadge: String(c.endBadge ?? c.chapterEnding ?? c.endingBadge ?? c.endType ?? c.chapterEndStatus ?? '').trim(),
      };
    });

    if (chapters.length > 0 && chapters.some((c) => !c.wordCount)) {
      const wcRes = await workerApi.storyWords(storyId).catch(() => null);
      const wcMap = wcRes?.wordCounts || {};
      if (Object.keys(wcMap).length > 0) {
        chapters = chapters.map((c) => ({
          ...c,
          wordCount: c.wordCount || Number(wcMap[c.id]) || 0,
        }));
      }
    }

    return setCached(key, {
      id: storyId,
      title: info.title || info.name || storyId,
      author: info.author || info.authorName || '',
      uploaderId: String(info.uploaderId || ''),
      uploaderName: String(info.uploaderName || ''),
      cover: info.cover || info.coverUrl || '',
      blogUrl: String(
        info.blogUrl || info.blogLink || info.blogURL || info.postUrl || info.sourceUrl || info.link || ''
      ).trim(),
      status: normalizeStatus(info.status || info.state),
      summary: info.summary || info.synopsis || info.description || '',
      fullPrice: parseChapterPrice(info.fullPrice ?? info.price ?? 0),
      tags: normalizeTags(info.tags || info.genre),
      chapters,
    });
  })().finally(() => inflight.delete(key));

  inflight.set(key, req);
  return req;
}

function decodeHtmlEntities(str) {
  if (!str || typeof document === 'undefined') return String(str || '');
  const txt = document.createElement('textarea');
  txt.innerHTML = str;
  return txt.value.replace(/\u00a0/g, ' ');
}

export async function fetchChapterContent(storyId, chapterId, customerId = '') {
  const key = `chap_${storyId}_${chapterId}_${customerId || 'guest'}`;
  const cached = getCached(key);
  if (cached) return cached;
  if (inflight.has(key)) return inflight.get(key);

  const req = (async () => {
    const res = await workerApi.readChapter(storyId, chapterId, customerId).catch(() => null);
    const ch = res?.chapter || null;
    const rawText = ch?.content || ch?.text || ch?.body || '';
    const withImgTokens = String(rawText).replace(
      /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi,
      (_, src) => {
        const s = String(src || '').trim();
        if (
          s.startsWith('https://') ||
          s.startsWith('http://') ||
          s.startsWith('/') ||
          s.startsWith('data:image/')
        ) {
          return `\n__MEOW_IMG__:${s}\n`;
        }
        return '\n';
      }
    );
    const withNewlines = withImgTokens
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '');

    const plain = decodeHtmlEntities(withNewlines)
      .replace(/[ \t]+/g, ' ')
      .trim();

    const paragraphs = plain
      ? plain.split(/\n+/).map((x) => x.trim()).filter(Boolean)
      : ['Chương này chưa có nội dung hoặc đang được cập nhật.'];

    return setCached(key, {
      title: decodeHtmlEntities(ch?.title || `Chương ${chapterId}`),
      paragraphs,
      wordCount: Number(ch?.wordCount || ch?.words || ch?.word_count || 0) || 0,
      views: Number(ch?.views || 0) || 0,
      updatedAt: Number(ch?.updatedAt || ch?.createdAt || 0) || 0,
    });
  })().finally(() => inflight.delete(key));

  inflight.set(key, req);
  return req;
}

export async function fetchCommunityMeta() {
  const key = 'community_meta';
  const cached = getCached(key);
  if (cached) return cached;
  if (inflight.has(key)) return inflight.get(key);

  const req = (async () => {
    const [annRaw, roomsRaw] = await Promise.all([
      getJson('/meowAnnouncements.json').catch(() => ({})),
      getJson('/meowChat/rooms.json').catch(() => ({})),
    ]);

    const announcements = Object.entries(annRaw || {})
      .map(([id, v]) => ({
        id,
        text: decodeHtmlEntities(String(v?.title || v?.text || v?.html || '').replace(/<[^>]+>/g, ' ').trim()),
        active: v?.active !== false,
        order: Number(v?.order) || 0,
      }))
      .filter((x) => x.text)
      .sort((a, b) => a.order - b.order);

    const roomsObj = roomsRaw && typeof roomsRaw === 'object' ? roomsRaw : {};
    const generalRoom = {
      id: 'general',
      name: roomsObj.general?.name || 'Phòng chung',
      locked: Boolean(roomsObj.general?.locked),
    };
    const otherRooms = Object.entries(roomsObj)
      .filter(([id]) => id !== 'general')
      .map(([id, v]) => ({
        id,
        name: v?.name || id,
        locked: Boolean(v?.locked),
      }));
    const chatRooms = [generalRoom, ...otherRooms];

    return setCached(key, { announcements, chatRooms });
  })().finally(() => inflight.delete(key));

  inflight.set(key, req);
  return req;
}

export async function fetchStoryCommunity(storyId) {
  const key = `story_community_${storyId}`;
  const cached = getCached(key);
  if (cached) return cached;

  const [cmtRaw, reactRaw] = await Promise.all([
    getJson(`/meowStoryComments/${encodeURIComponent(storyId)}.json`).catch(() => ({})),
    getJson(`/meowStoryReactions/${encodeURIComponent(storyId)}.json`).catch(() => ({})),
  ]);

  const comments = Object.entries(cmtRaw || {})
    .map(([id, v]) => ({
      id,
      customerId: String(v?.customerId || ''),
      author: v?.name || v?.customerName || v?.author || 'Độc giả',
      avatar: String(v?.avatar || ''),
      text: decodeHtmlEntities(String(v?.text || v?.comment || v?.content || '').trim()),
      createdAt: Number(v?.createdAt) || 0,
      replies: Object.entries(v?.replies || {})
        .map(([rid, rv]) => ({
          id: rid,
          customerId: String(rv?.customerId || ''),
          author: rv?.name || rv?.author || 'Độc giả',
          avatar: String(rv?.avatar || ''),
          text: decodeHtmlEntities(String(rv?.text || rv?.content || '').trim()),
          createdAt: Number(rv?.createdAt) || 0,
        }))
        .filter((r) => r.text)
        .sort((a, b) => a.createdAt - b.createdAt),
    }))
    .filter((c) => c.text)
    .sort((a, b) => b.createdAt - a.createdAt);

  const reactions = {};
  Object.values(reactRaw || {}).forEach((item) => {
    const r = typeof item === 'string' ? item : item?.reaction || item?.emoji;
    if (r) reactions[r] = (reactions[r] || 0) + 1;
  });

  return setCached(key, { comments, reactions });
}

export async function fetchWalletExtra(customerId) {
  if (!customerId) return { transactions: [], purchases: [] };
  const key = `wallet_extra_${customerId}`;
  const cached = getCached(key);
  if (cached) return cached;

  const data = await workerApi.walletExtra(customerId).catch(() => ({ transactions: [], purchases: [] }));
  return setCached(key, {
    transactions: Array.isArray(data?.transactions) ? data.transactions : [],
    purchases: Array.isArray(data?.purchases) ? data.purchases : [],
  });
}

export async function fetchCustomerAccess(customerId, forceRefresh = false) {
  if (!customerId) {
    return {
      books: {},
      chapterVip: {},
      follows: {},
      purchases: {},
      readingHistory: {},
      staffRole: '',
      isEditor: false,
      editorProfile: null,
      earnedPoints: 0,
      availablePoints: 0,
      eligibleAmount: 0,
    };
  }
  const key = `customer_access_${customerId}`;
  if (!forceRefresh) {
    const cached = getCached(key, ACCESS_CACHE_TTL_MS);
    if (cached) return cached;
    if (inflight.has(key)) return inflight.get(key);
  }
  const req = workerApi
    .customerMe(customerId)
    .then((res) => setCached(key, res))
    .finally(() => inflight.delete(key));
  inflight.set(key, req);
  return req;
}

export async function toggleStoryFollow(customerId, storyId, shouldFollow) {
  await workerApi.toggleFollow(customerId, storyId, shouldFollow);
  if (customerId) clearStoryCache(`customer_access_${customerId}`);
}

export async function postStoryComment(storyId, { customerId, author, text }) {
  const res = await workerApi.postComment(storyId, { customerId, author, text });
  clearStoryCache(`story_community_${storyId}`);
  clearStoryCache('recent_comments');
  return res;
}

export async function setStoryReaction(storyId, userKey, emoji) {
  const res = await workerApi.setReaction(storyId, userKey, emoji);
  clearStoryCache(`story_community_${storyId}`);
  return res;
}

export async function postStoryReply(storyId, commentId, { customerId, author, text }) {
  const res = await workerApi.postReply(storyId, commentId, { customerId, author, text });
  clearStoryCache(`story_community_${storyId}`);
  clearStoryCache('recent_comments');
  return res;
}

export async function deleteStoryComment(storyId, commentId, customerId = '') {
  await workerApi.deleteComment(storyId, commentId, customerId);
  clearStoryCache(`story_community_${storyId}`);
  clearStoryCache('recent_comments');
}

export async function deleteStoryReply(storyId, commentId, replyId, customerId = '') {
  await workerApi.deleteReply(storyId, commentId, replyId, customerId);
  clearStoryCache(`story_community_${storyId}`);
  clearStoryCache('recent_comments');
}

export function canSeeAuthor(authorName, stories = [], access = null) {
  if (access?.staffRole) return true;
  const target = String(authorName || '').trim().toLocaleLowerCase('vi');
  if (!target) return false;
  const boughtIds = new Set();
  Object.entries(access?.books || {}).forEach(([sid, val]) => {
    if (val) boughtIds.add(String(sid));
  });
  Object.values(access?.purchases || {}).forEach((p) => {
    if (p?.storyId) boughtIds.add(String(p.storyId));
  });
  if (boughtIds.size === 0) return false;
  return stories.some(
    (s) => boughtIds.has(String(s.id)) && String(s.author || '').trim().toLocaleLowerCase('vi') === target
  );
}

export async function fetchRecentComments(stories = []) {
  const key = 'recent_comments';
  const cached = getCached(key);
  if (cached) return cached;

  const titleMap = {};
  stories.forEach((s) => {
    titleMap[s.id] = s.title;
  });

  const edgeRes = await workerApi.publicRecentComments().catch(() => null);
  if (edgeRes && edgeRes.ok && Array.isArray(edgeRes.comments)) {
    const rows = edgeRes.comments.map((c) => ({
      ...c,
      type: c.type || (c.chapterId ? (c.paraKey ? 'paragraph' : 'chapter') : 'story'),
      storyTitle: titleMap[c.storyId] || c.storyId,
      text: decodeHtmlEntities(String(c.text || '').trim()),
      replies: Array.isArray(c.replies)
        ? c.replies.map((r) => ({ ...r, text: decodeHtmlEntities(String(r.text || '').trim()) }))
        : [],
    }));
    return setCached(key, rows.slice(0, 120));
  }

  const [raw, readerRaw] = await Promise.all([
    getJson('/meowStoryComments.json').catch(() => ({})),
    getJson('/readerCommunity.json').catch(() => ({})),
  ]);
  const rows = [];
  Object.entries(raw || {}).forEach(([storyId, cmts]) => {
    Object.entries(cmts || {}).forEach(([id, c]) => {
      const txt = decodeHtmlEntities(String(c?.text || c?.comment || '').trim());
      if (!txt) return;
      const replies = Object.entries(c?.replies || {})
        .filter(([, r]) => r && typeof r.text === 'string' && r.text.trim())
        .map(([rid, r]) => ({
          id: rid,
          author: r.name || r.username || 'Độc giả',
          avatar: String(r.avatar || ''),
          text: decodeHtmlEntities(String(r.text || '').trim()),
          createdAt: Number(r.createdAt || r.at) || 0,
        }));
      rows.push({
        id,
        type: 'story',
        storyId,
        chapterId: '',
        paraKey: '',
        storyTitle: titleMap[storyId] || storyId,
        author: c?.name || c?.customerName || 'Độc giả',
        avatar: String(c?.avatar || ''),
        text: txt,
        replies,
        createdAt: Math.max(Number(c?.createdAt) || 0, ...replies.map((r) => r.createdAt)),
      });
    });
  });
  Object.entries(readerRaw || {}).forEach(([sidKey, chaps]) => {
    const storyId = decodeURIComponent(sidKey);
    Object.entries(chaps || {}).forEach(([cidKey, chapNode]) => {
      const chapterId = decodeURIComponent(cidKey);
      Object.entries(chapNode?.threads || {}).forEach(([rawPara, items]) => {
        const m = String(rawPara || '').match(/^paragraph[:_-]?(\d+)$/i);
        const normPara = rawPara === 'chapter' ? 'chapter' : m ? m[1] : String(rawPara || 'chapter');
        const isChap = normPara === 'chapter';
        Object.entries(items || {}).forEach(([id, c]) => {
          const txt = decodeHtmlEntities(String(c?.text || '').trim());
          if (!txt) return;
          rows.push({
            id: `rc_${cidKey}_${rawPara}_${id}`,
            type: isChap ? 'chapter' : 'paragraph',
            storyId,
            chapterId,
            paraKey: isChap ? '' : normPara,
            storyTitle: titleMap[storyId] || storyId,
            author: c?.name || 'Độc giả',
            avatar: String(c?.avatar || ''),
            text: txt,
            replies: [],
            createdAt: Number(c?.at) || 0,
          });
        });
      });
    });
  });
  rows.sort((a, b) => b.createdAt - a.createdAt);
  return setCached(key, rows.slice(0, 120));
}

export async function fetchWealthRanking() {
  const key = 'wealth_ranking';
  const cached = getCached(key);
  if (cached) return cached;

  const res = await workerApi.publicRanking().catch(() => ({ ranking: [] }));
  const list = Array.isArray(res?.ranking) ? res.ranking : [];
  return setCached(key, list);
}

const CALENDAR_READS_PREFIX = 'MEOW_CALENDAR_READS_V1_';

/**
 * Formats a timestamp into a YYYY-MM-DD key using Vietnam timezone (Asia/Ho_Chi_Minh).
 */
export function getVnDateKey(ms = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const v = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${v.year}-${v.month}-${v.day}`;
}

function readStorageKey(customerId) {
  return `${CALENDAR_READS_PREFIX}${encodeURIComponent(String(customerId || ''))}`;
}

export function loadCalendarReadsMap(customerId) {
  if (!customerId || typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(readStorageKey(customerId)) || '{}') || {};
  } catch {
    return {};
  }
}

/**
 * Records a read chapter in the per-customer daily reading journal stored in localStorage.
 */
export function recordCalendarRead({
  customerId,
  storyId,
  chapterId,
  storyTitle,
  chapterTitle,
  at = Date.now(),
}) {
  if (!customerId || !storyId || !chapterId || typeof localStorage === 'undefined') return;
  const day = getVnDateKey(at);
  const data = loadCalendarReadsMap(customerId);
  const items = Array.isArray(data[day]) ? [...data[day]] : [];
  const nextEntry = {
    storyId: String(storyId),
    chapterId: String(chapterId),
    storyName: String(storyTitle || storyId),
    chapterName: String(chapterTitle || `Chương ${chapterId}`),
    at: Number(at) || Date.now(),
  };
  const idx = items.findIndex(
    (x) => String(x?.storyId) === nextEntry.storyId && String(x?.chapterId) === nextEntry.chapterId
  );
  if (idx >= 0) items.splice(idx, 1);
  items.unshift(nextEntry);
  data[day] = items.slice(0, 250);
  try {
    localStorage.setItem(readStorageKey(customerId), JSON.stringify(data));
  } catch {}
}

/**
 * Returns chapters read on a given YYYY-MM-DD day key, merged with remote readingHistory if supplied.
 */
export function getCalendarReadsForDate(customerId, dateKey, readingHistoryMap = null) {
  if (!customerId || !dateKey) return [];
  const localMap = loadCalendarReadsMap(customerId);
  const list = Array.isArray(localMap[dateKey]) ? [...localMap[dateKey]] : [];
  if (readingHistoryMap && typeof readingHistoryMap === 'object') {
    Object.values(readingHistoryMap).forEach((entry) => {
      if (!entry || !entry.storyId || !entry.chapterId || !entry.updatedAt) return;
      if (getVnDateKey(Number(entry.updatedAt)) !== dateKey) return;
      const dup = list.some(
        (x) => String(x.storyId) === String(entry.storyId) && String(x.chapterId) === String(entry.chapterId)
      );
      if (!dup) {
        list.push({
          storyId: String(entry.storyId),
          chapterId: String(entry.chapterId),
          storyName: String(entry.storyTitle || entry.storyId),
          chapterName: String(entry.chapterTitle || `Chương ${entry.chapterId}`),
          at: Number(entry.updatedAt),
        });
      }
    });
  }
  return list.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
}

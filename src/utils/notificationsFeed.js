/**
 * Builds unified story & chapter update notifications for both
 * the TopBar "Hộp thư Meow" popover and the dedicated /notifications page.
 */
export function buildUpdateNotifications({
  stories = [],
  recentChapters = [],
  readIds = {},
  filterMode = 'all',
  userAccess = {},
}) {
  const storyMap = Object.fromEntries((stories || []).map((s) => [s.id, s]));

  const matchStoryFilter = (sid) => {
    if (filterMode === 'followed') return Boolean(userAccess?.follows?.[sid]);
    if (filterMode === 'bought') {
      return Boolean(userAccess?.books?.[sid] || userAccess?.purchases?.[`full_${sid}`]);
    }
    return true;
  };

  const chapterItems = (recentChapters || [])
    .filter((ch) => ch && ch.storyId && ch.chapterId && matchStoryFilter(ch.storyId))
    .map((ch) => {
      const id = `ch_${ch.storyId}_${ch.chapterId}`;
      const st = storyMap[ch.storyId];
      return {
        id,
        kind: 'chapter',
        storyId: ch.storyId,
        chapterId: ch.chapterId,
        url: `/read/${ch.storyId}/${ch.chapterId}`,
        title: `Chương mới: ${ch.chapterTitle}`,
        desc: ch.storyTitle || st?.title || ch.storyId,
        storyTitle: ch.storyTitle || st?.title || ch.storyId,
        cover: ch.cover || st?.cover || '',
        createdAt: Number(ch.updatedAt) || 0,
        unread: !readIds[id] && !readIds[ch.storyId],
      };
    });

  const chaptersByStory = new Set(chapterItems.map((it) => it.storyId));
  const nowMs = Date.now();
  const recentWindowMs = 14 * 24 * 3600 * 1000;

  const storyItems = (stories || [])
    .filter((s) => {
      if (!s?.id || !matchStoryFilter(s.id)) return false;
      const isRecent = s.createdAt > 0 && nowMs - s.createdAt <= recentWindowMs;
      return isRecent || !chaptersByStory.has(s.id);
    })
    .map((s) => {
      const id = `st_${s.id}`;
      return {
        id,
        kind: 'story',
        storyId: s.id,
        chapterId: '',
        url: `/story/${s.id}`,
        title: `Truyện mới: ${s.title}`,
        desc:
          s.chaptersCount > 0
            ? `${s.chaptersCount} chương · ${(s.tags || []).slice(0, 2).join(', ') || 'Mini Meow'}`
            : 'Một câu chuyện mới vừa có mặt tại Mini Meow',
        storyTitle: s.title,
        cover: s.cover || '',
        createdAt: Number(s.createdAt || s.updatedAt) || 0,
        unread: !readIds[id] && !readIds[s.id],
      };
    });

  return [...chapterItems, ...storyItems].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

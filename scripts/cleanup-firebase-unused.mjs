const DB = 'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';
const SECRET = String(process.env.FIREBASE_DB_SECRET || '').trim();

if (!SECRET) {
  console.error('Thiếu FIREBASE_DB_SECRET trong biến môi trường.');
  process.exit(1);
}

const UNUSED_NODES = [
  'communityChat',
  'customerLoginIndex',
  'doanhthu',
  'meow-cloud',
  'meowAccountMergeRequests',
  'meowActivity',
  'meowBills',
  'meowChats',
  'meowCustomers',
  'meowDocs',
  'meowGameMail',
  'meowOnline',
  'meowSessions',
  'meowStore',
  'mieuCacStoryStats',
  'previewGuide',
  'publicStats',
  'readerMiniSessions',
  'siteSettings',
  'sofyMusicTracks',
  'storeProducts',
  'storyCatalogMigration',
  'storyContent',
  'storyLike',
  'storyLikes',
  'tarotPrayerWishes',
  'tarotWishes',
];

function authUrl(path, query = '') {
  const sep = query ? '&' : '?';
  return `${DB}${path}.json${query ? `?${query}` : ''}${sep}auth=${encodeURIComponent(SECRET)}`;
}

async function run() {
  const catalogRes = await fetch(authUrl('/storyCatalog'));
  if (!catalogRes.ok) throw new Error(`GET /storyCatalog: ${catalogRes.status}`);
  const catalog = (await catalogRes.json()) || {};

  let syncedCovers = 0;
  for (const [sid, item] of Object.entries(catalog)) {
    const r2Url = String(item?.info?.cover || item?.cover || '').trim();
    if (!r2Url.startsWith('https://')) continue;
    const storyCoverRes = await fetch(authUrl(`/stories/${encodeURIComponent(sid)}/info/cover`));
    if (!storyCoverRes.ok) continue;
    const curCover = String((await storyCoverRes.json()) || '').trim();
    if (curCover && !curCover.startsWith('https://')) {
      const putRes = await fetch(authUrl(`/stories/${encodeURIComponent(sid)}/info/cover`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(r2Url),
      });
      if (putRes.ok) syncedCovers += 1;
    }
  }
  console.log(`Đã đồng bộ ${syncedCovers} link bìa còn lại sang nhánh /stories.`);

  let deletedNodes = 0;
  for (const node of UNUSED_NODES) {
    const delRes = await fetch(authUrl(`/${node}`), { method: 'DELETE' });
    if (delRes.ok) deletedNodes += 1;
    else console.warn(`Không xóa được /${node}: HTTP ${delRes.status}`);
  }
  console.log(`Đã xóa sạch ${deletedNodes}/${UNUSED_NODES.length} nhánh dư thừa trên Firebase.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

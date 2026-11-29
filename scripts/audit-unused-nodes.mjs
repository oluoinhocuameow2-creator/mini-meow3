import fs from 'node:fs';
import path from 'node:path';

const DB = 'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';
const BACKUP_DIR = path.resolve('backup-unused-nodes');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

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

function fmt(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function run() {
  const results = [];
  let totalBytes = 0;

  for (const node of UNUSED_NODES) {
    try {
      const shRes = await fetch(`${DB}/${node}.json?shallow=true`);
      const shData = await shRes.json();
      const keyCount = shData && typeof shData === 'object' ? Object.keys(shData).length : shData ? 1 : 0;

      const res = await fetch(`${DB}/${node}.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rawText = await res.text();
      const bytes = Buffer.byteLength(rawText, 'utf-8');
      totalBytes += bytes;

      fs.writeFileSync(path.join(BACKUP_DIR, `${node}.json`), rawText, 'utf-8');
      results.push({ node, keyCount, bytes });
    } catch (err) {
      results.push({ node, keyCount: -1, bytes: 0, error: err.message });
    }
  }

  results.sort((a, b) => b.bytes - a.bytes);
  console.log('=== KẾT QUẢ KIỂM TRA & BACKUP 27 NHÁNH ===');
  for (const r of results) {
    console.log(
      `${r.node.padEnd(26)} | keys: ${String(r.keyCount).padStart(5)} | size: ${fmt(r.bytes).padStart(9)}${r.error ? ' | ERR: ' + r.error : ''}`
    );
  }
  console.log(`\nTổng dung lượng 27 nhánh: ${fmt(totalBytes)}`);
  console.log(`Đã backup toàn bộ về: ${BACKUP_DIR}`);
}

run();

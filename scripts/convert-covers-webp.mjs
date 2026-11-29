import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DB = 'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';
const BACKUP_DIR = path.resolve('backup-covers');
const PREVIEW_DIR = path.resolve('preview-webp');

fs.mkdirSync(BACKUP_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

async function getJson(p) {
  const res = await fetch(`${DB}${p}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${p}`);
  return res.json();
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], 'base64') };
}

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function processCover(key, title, dataUrl, targets) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return null;

  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
  const origExt = parsed.mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const origFile = `${safeKey}.${origExt}`;
  const webpFile = `${safeKey}.webp`;

  fs.writeFileSync(path.join(BACKUP_DIR, origFile), parsed.buffer);
  fs.writeFileSync(
    path.join(BACKUP_DIR, `${safeKey}.json`),
    JSON.stringify({ key, title, targets, cover: dataUrl })
  );

  const webpBuf = await sharp(parsed.buffer)
    .resize({ width: 520, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  fs.writeFileSync(path.join(PREVIEW_DIR, webpFile), webpBuf);
  fs.writeFileSync(path.join(PREVIEW_DIR, origFile), parsed.buffer);

  return {
    key,
    title: title || key,
    origFile,
    webpFile,
    origBytes: parsed.buffer.length,
    webpBytes: webpBuf.length,
    targets,
  };
}

async function run() {
  const items = [];
  let totalOrig = 0;
  let totalWebp = 0;

  console.log('1. Đang tải featuredBanner...');
  const banner = await getJson('/featuredBanner.json');
  if (Array.isArray(banner)) {
    for (let i = 0; i < banner.length; i++) {
      const b = banner[i];
      if (b?.cover && String(b.cover).startsWith('data:image/')) {
        const res = await processCover(`banner_${i}_${b.id || i}`, `[Banner ${i + 1}] ${b.title || b.name || ''}`, b.cover, [`/featuredBanner/${i}/cover`]);
        if (res) {
          items.push(res);
          totalOrig += res.origBytes;
          totalWebp += res.webpBytes;
        }
      }
    }
  }

  console.log('2. Đang lấy danh sách ID từ storyCatalog & stories...');
  const [catSh, storiesSh] = await Promise.all([
    getJson('/storyCatalog.json?shallow=true'),
    getJson('/stories.json?shallow=true'),
  ]);
  const allIds = Array.from(new Set([
    ...Object.keys(catSh || {}),
    ...Object.keys(storiesSh || {}),
  ]));
  console.log(`Tìm thấy ${allIds.length} truyện. Đang xử lý từng truyện...`);

  for (let i = 0; i < allIds.length; i++) {
    const id = allIds[i];
    const [catInfo, storyInfo] = await Promise.all([
      getJson(`/storyCatalog/${id}/info.json`).catch(() => null),
      getJson(`/stories/${id}/info.json`).catch(() => null),
    ]);
    const info = storyInfo || catInfo || {};
    const cover = storyInfo?.cover || catInfo?.cover || '';
    if (!String(cover).startsWith('data:image/')) continue;

    const targets = [];
    if (storyInfo?.cover) targets.push(`/stories/${id}/info/cover`);
    if (catInfo?.cover) targets.push(`/storyCatalog/${id}/info/cover`);

    const res = await processCover(`story_${id}`, info.title || info.name || id, cover, targets);
    if (res) {
      items.push(res);
      totalOrig += res.origBytes;
      totalWebp += res.webpBytes;
    }
    if ((i + 1) % 10 === 0 || i === allIds.length - 1) {
      console.log(`  Đã xử lý ${i + 1}/${allIds.length} truyện...`);
    }
  }

  const savedPct = totalOrig ? (((totalOrig - totalWebp) / totalOrig) * 100).toFixed(1) : '0';
  const cardsHtml = items
    .map(
      (it) => `
      <div class="card">
        <div class="title">${it.title}</div>
        <div class="pair">
          <div>
            <div class="lbl">Gốc (${fmtSize(it.origBytes)})</div>
            <img src="./${it.origFile}" loading="lazy" />
          </div>
          <div>
            <div class="lbl ok">WebP (${fmtSize(it.webpBytes)})</div>
            <img src="./${it.webpFile}" loading="lazy" />
          </div>
        </div>
      </div>`
    )
    .join('\n');

  const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Preview Nén Ảnh WebP (${items.length} ảnh)</title>
<style>
  body { font-family: system-ui, sans-serif; background: #f3f9ff; color: #1e3b54; margin: 0; padding: 20px; }
  .summary { background: #fff; border: 1px solid #cde4f7; border-radius: 10px; padding: 16px; margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
  .card { background: #fff; border: 1px solid #cde4f7; border-radius: 10px; padding: 12px; }
  .title { font-weight: 700; font-size: 13px; margin-bottom: 10px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .lbl { font-size: 11px; font-weight: 700; margin-bottom: 4px; color: #5b7b96; }
  .lbl.ok { color: #0284c7; }
  img { width: 100%; aspect-ratio: 3/4; object-fit: cover; border-radius: 6px; border: 1px solid #e2eef9; }
</style>
</head>
<body>
  <div class="summary">
    <h2>Kiểm tra ảnh trước khi ghi lên Firebase</h2>
    <p>Tổng số ảnh base64 tìm thấy: <b>${items.length}</b> | Tổng dung lượng gốc: <b>${fmtSize(totalOrig)}</b> → Sau khi nén WebP: <b>${fmtSize(totalWebp)}</b> (Giảm <b>${savedPct}%</b>)</p>
  </div>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;

  fs.writeFileSync(path.join(PREVIEW_DIR, 'index.html'), html, 'utf-8');
  console.log(`\nHOÀN TẤT BƯỚC 1:`);
  console.log(`- Số ảnh đã backup & nén thử: ${items.length}`);
  console.log(`- Tổng gốc: ${fmtSize(totalOrig)} -> WebP: ${fmtSize(totalWebp)} (Giảm ${savedPct}%)`);
  console.log(`- Trang xem trước: ${path.join(PREVIEW_DIR, 'index.html')}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

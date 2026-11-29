import fs from 'node:fs';
import path from 'node:path';

const DB = 'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';
const BACKUP_DIR = path.resolve('backup-covers');
const PREVIEW_DIR = path.resolve('preview-webp');

async function putJson(p, value) {
  const res = await fetch(`${DB}${p}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`PUT ${p} failed: HTTP ${res.status}`);
}

async function run() {
  const jsonFiles = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.json'));
  console.log(`Chuẩn bị cập nhật ${jsonFiles.length} ảnh WebP lên Firebase (giữ nguyên backup-covers)...`);

  let updatedPaths = 0;
  for (let i = 0; i < jsonFiles.length; i++) {
    const meta = JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, jsonFiles[i]), 'utf-8'));
    const safeKey = jsonFiles[i].replace(/\.json$/, '');
    const webpPath = path.join(PREVIEW_DIR, `${safeKey}.webp`);
    if (!fs.existsSync(webpPath)) continue;

    const webpDataUrl = 'data:image/webp;base64,' + fs.readFileSync(webpPath).toString('base64');
    for (const targetPath of meta.targets || []) {
      await putJson(targetPath, webpDataUrl);
      updatedPaths++;
    }

    if ((i + 1) % 10 === 0 || i === jsonFiles.length - 1) {
      console.log(`  Đã cập nhật ${i + 1}/${jsonFiles.length} mục (${updatedPaths} đường dẫn)...`);
    }
  }

  console.log(`\nHOÀN TẤT: Đã thay thế ${updatedPaths} đường dẫn cover sang WebP trên Firebase. Thư mục backup-covers/ vẫn được giữ nguyên.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

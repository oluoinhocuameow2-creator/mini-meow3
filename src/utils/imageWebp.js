import { workerApi } from '../services/api';

let r2ConfirmHandler = null;

export function registerR2ConfirmHandler(fn) {
  r2ConfirmHandler = typeof fn === 'function' ? fn : null;
  return () => {
    if (r2ConfirmHandler === fn) r2ConfirmHandler = null;
  };
}

export async function askR2QuotaConfirm(message) {
  if (r2ConfirmHandler) {
    return Boolean(await r2ConfirmHandler(message));
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm(message);
  }
  return false;
}

export async function uploadWebpToStorage(
  dataUrl,
  { folder = 'uploads', itemId = '', customerId = '', room = '', token = '' } = {}
) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (!dataUrl.startsWith('data:image/webp;base64,')) return dataUrl;
  try {
    const res = await workerApi.uploadMedia(
      { dataUrl, folder, itemId, customerId, room, confirmOverQuota: false },
      token || undefined
    );
    return res?.url || dataUrl;
  } catch (err) {
    if (err?.code === 'R2_QUOTA_EXCEEDED') {
      const ok = await askR2QuotaConfirm(err.message);
      if (!ok) {
        throw new Error('Đã hủy lưu ảnh.');
      }
      const res = await workerApi.uploadMedia(
        { dataUrl, folder, itemId, customerId, room, confirmOverQuota: true },
        token || undefined
      );
      return res?.url || dataUrl;
    }
    throw err;
  }
}

function encodeCanvasWebp(img, maxWidth, quality) {
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/webp', quality);
}

export async function compressImageToWebp(file, maxWidth = 900, quality = 0.8, maxBytes = 220000) {
  if (!file) return '';
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Tệp không phải hình ảnh hợp lệ'));
      img.onload = () => {
        const attempts = [
          [maxWidth, quality],
          [maxWidth, Math.min(quality, 0.72)],
          [Math.round(maxWidth * 0.82), 0.65],
          [Math.round(maxWidth * 0.68), 0.56],
          [Math.round(maxWidth * 0.56), 0.46],
        ];
        let result = '';
        for (const [w, q] of attempts) {
          result = encodeCanvasWebp(img, w, q);
          if (!result.startsWith('data:image/webp')) {
            reject(new Error('Trình duyệt không hỗ trợ chuyển ảnh sang WebP'));
            return;
          }
          if (!maxBytes || result.length <= maxBytes) break;
        }
        resolve(result);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function getDataUrlKb(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return 0;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const b64Len = dataUrl.length - comma - 1;
  return Math.max(1, Math.round((b64Len * 3) / 4 / 1024));
}

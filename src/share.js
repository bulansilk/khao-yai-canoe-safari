// share.js — แชร์/บันทึกรูปแบบเดียวกันทั้งแอป: มีเมนูแชร์ของเครื่อง (iPhone Safari) → ใช้เลย ไม่มี/ยกเลิกไม่ได้ → ดาวน์โหลดไฟล์
const url = (p) => import.meta.env.BASE_URL + p;
export const uiPath = (name) => url('ui/' + name);

export function canvasToBlob(canvas, type = 'image/png', q = 0.92) { return new Promise((res) => canvas.toBlob(res, type, q)); }

export function downloadBlob(blob, filename) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// คืน 'shared' | 'saved' | 'cancelled'
export async function shareBlob(blob, filename, title = 'Khao Yai Canoe Safari', text = '') {
  const file = new File([blob], filename, { type: blob.type || 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title, text }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  downloadBlob(blob, filename); return 'saved';
}

export function loadImage(src) {
  return new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = src; });
}

// วาดภาพแบบ cover ลงสี่เหลี่ยม (x,y,w,h) ของ ctx
export function drawCover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.max(w / iw, h / ih), dw = iw * k, dh = ih * k;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

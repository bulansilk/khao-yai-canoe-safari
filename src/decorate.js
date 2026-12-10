// decorate.js — หน้า "แต่งรูปก่อนแชร์": เลือกกรอบ (share_frames) + แปะสติกเกอร์ (stickers) บนรูป แล้วแชร์/บันทึกเป็นภาพเดียว
//   เรียก openDecorate(imageSource, { name }) — imageSource = canvas / รูป (URL, dataURL) ; ตำแหน่งสติกเกอร์เก็บเป็นสัดส่วน 0–1 ของภาพผลลัพธ์ ภาพตัวอย่างกับภาพที่บันทึกจึงตรงกัน
//   กรอบ/สติกเกอร์ = public/ui/frame_*.png, sticker_*.png (ตัดโดย tools/slice-ui.py) · ช่องรูปของกรอบโปร่งใส วางรูปไว้ใต้กรอบ (cover) แล้วทับกรอบ
import { shareBlob, downloadBlob, canvasToBlob, loadImage, drawCover, uiPath } from './share.js';

export const FRAMES = [
  { id: 'none', name: 'ไม่ใส่กรอบ' }, { id: 'leaf', name: 'ใบไม้', img: 'frame_leaf' }, { id: 'paw', name: 'รอยเท้า', img: 'frame_paw' },
  { id: 'vine', name: 'เถาวัลย์', img: 'frame_vine' }, { id: 'gold', name: 'ทอง', img: 'frame_gold' },
];
export const STICKERS = [
  ['hornbill', 'นกกก'], ['gaur', 'กระทิง'], ['elephant', 'ช้าง'], ['tiger', 'เสือ'], ['takong', 'ตะกอง'], ['deer', 'กวาง'],
  ['macaque', 'ลิง'], ['gibbon', 'ชะนี'], ['canoe', 'เรือ'], ['banana', 'กล้วย'], ['camera', 'กล้อง'], ['medal', 'เหรียญ'],
].map(([id, name]) => ({ id, name, img: 'sticker_' + id }));

const cache = {};
const img = (name) => (cache[name] ||= loadImage(uiPath(name + '.png')));
const $ = (id) => document.getElementById(id);
let st = null, root = null;       // st = { photo, frame, stickers:[{img, x, y, w}], sel, name, onDone }

// วาดผลลัพธ์ลง canvas ขนาด width (สูงตามสัดส่วนกรอบ / สัดส่วนรูปถ้าไม่มีกรอบ) — ใช้ทั้งตัวอย่างและตอนบันทึก
export async function compose(photo, frameId, stickers, width) {
  const frame = frameId !== 'none' ? await img(FRAMES.find((f) => f.id === frameId).img) : null;
  const ar = frame ? frame.naturalWidth / frame.naturalHeight : (photo.naturalWidth || photo.width) / (photo.naturalHeight || photo.height);
  const c = document.createElement('canvas'); c.width = Math.round(width); c.height = Math.round(width / ar);
  const g = c.getContext('2d'); g.fillStyle = '#16251a'; g.fillRect(0, 0, c.width, c.height);
  drawCover(g, photo, 0, 0, c.width, c.height);
  for (const s of stickers) { const w = s.w * c.width, h = w * s.img.naturalHeight / s.img.naturalWidth; g.drawImage(s.img, s.x * c.width - w / 2, s.y * c.height - h / 2, w, h); }
  if (frame) g.drawImage(frame, 0, 0, c.width, c.height);
  return c;
}

function ensureRoot() {
  if (root) return;
  root = document.createElement('section'); root.id = 'pageDeco'; root.className = 'page deco'; root.hidden = true;
  root.innerHTML = `<div class="dstage"><canvas id="decoCanvas"></canvas></div>
    <div class="dsel" id="decoSel" hidden><button data-act="small">เล็กลง</button><button data-act="big">ใหญ่ขึ้น</button><button data-act="del">ลบ</button></div>
    <div class="dtabs"><button class="on" data-tab="frames">กรอบ</button><button data-tab="stickers">สติกเกอร์</button></div>
    <div class="dtray" id="decoTray"></div>
    <div class="dbtns"><button class="plank wood" data-act="close"><span>ปิด</span></button><button class="plank orange" data-act="save"><span>บันทึก</span></button><button class="plank green" data-act="share"><span>แชร์</span></button></div>`;
  document.body.append(root);
  const tray = $('decoTray');
  const fillTray = (tab) => {
    root.querySelectorAll('.dtabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    tray.replaceChildren();
    for (const it of tab === 'frames' ? FRAMES : STICKERS) {
      const b = document.createElement('button'); b.className = 'dthumb'; b.dataset.kind = tab; b.dataset.id = it.id;
      b.innerHTML = it.img ? `<img src="${uiPath(it.img + '.png')}" alt="" draggable="false"><span>${it.name}</span>` : `<i>✕</i><span>${it.name}</span>`;
      tray.append(b);
    }
  };
  fillTray('frames'); root._fill = fillTray;
  root.querySelector('.dtabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) root._fill(b.dataset.tab); });
  tray.addEventListener('click', async (e) => {
    const b = e.target.closest('.dthumb'); if (!b || !st) return;
    if (b.dataset.kind === 'frames') { st.frame = b.dataset.id; tray.querySelectorAll('.dthumb').forEach((x) => x.classList.toggle('on', x === b)); }
    else { st.stickers.push({ id: b.dataset.id, img: await img('sticker_' + b.dataset.id), x: 0.5, y: 0.5, w: 0.3 }); st.sel = st.stickers.length - 1; }
    redraw();
  });
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]'); if (!a || !st) return; const act = a.dataset.act;
    if (act === 'close') { root.hidden = true; if (st.onDone) st.onDone(); return; }
    if (['small', 'big', 'del'].includes(act) && st.sel != null) {
      const s = st.stickers[st.sel];
      if (act === 'del') { st.stickers.splice(st.sel, 1); st.sel = null; } else s.w = Math.max(0.08, Math.min(0.9, s.w * (act === 'big' ? 1.2 : 1 / 1.2)));
      redraw(); return;
    }
    if (act === 'save' || act === 'share') {
      a.disabled = true;
      try {
        const out = await compose(st.photo, st.frame, st.stickers, Math.min(1080, st.photo.naturalWidth || st.photo.width || 1080));
        const blob = await canvasToBlob(out, 'image/jpeg', 0.92), name = `khao-yai-${Date.now()}.jpg`;
        if (act === 'share') await shareBlob(blob, name); else downloadBlob(blob, name);
      } finally { a.disabled = false; }
    }
  });
  // ลากสติกเกอร์บนภาพตัวอย่าง (pointer events: ใช้ได้ทั้งนิ้วและเมาส์)
  const cv = $('decoCanvas'); let drag = null;
  const rel = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, ar: r.width / r.height }; };
  cv.addEventListener('pointerdown', (e) => {
    if (!st) return; const p = rel(e); let hit = null;
    st.stickers.forEach((s, i) => { const h = s.w * s.img.naturalHeight / s.img.naturalWidth * p.ar; if (Math.abs(p.x - s.x) < s.w / 2 && Math.abs(p.y - s.y) < h / 2) hit = i; });   // ใบบนสุดที่โดน
    st.sel = hit; drag = hit == null ? null : { dx: p.x - st.stickers[hit].x, dy: p.y - st.stickers[hit].y };
    if (drag) cv.setPointerCapture(e.pointerId); redraw();
  });
  cv.addEventListener('pointermove', (e) => { if (!drag || st.sel == null) return; const p = rel(e), s = st.stickers[st.sel]; s.x = Math.max(0, Math.min(1, p.x - drag.dx)); s.y = Math.max(0, Math.min(1, p.y - drag.dy)); redraw(); });
  cv.addEventListener('pointerup', () => { drag = null; });
}

let drawing = false, again = false;
async function redraw() {
  if (drawing) { again = true; return; }
  drawing = true;
  try {
    const c = await compose(st.photo, st.frame, st.stickers, 720), cv = $('decoCanvas');
    cv.width = c.width; cv.height = c.height; const g = cv.getContext('2d'); g.drawImage(c, 0, 0);
    const s = st.sel != null ? st.stickers[st.sel] : null;
    if (s) { const w = s.w * c.width, h = w * s.img.naturalHeight / s.img.naturalWidth; g.strokeStyle = '#ffd24a'; g.lineWidth = 4; g.setLineDash([10, 8]); g.strokeRect(s.x * c.width - w / 2, s.y * c.height - h / 2, w, h); }   // กรอบประบอกใบที่เลือก (ไม่ติดไปกับภาพที่บันทึก)
    $('decoSel').hidden = !s;
  } finally { drawing = false; if (again) { again = false; redraw(); } }
}

// source: HTMLCanvasElement | URL/dataURL ของรูป
export async function openDecorate(source, opts = {}) {
  ensureRoot();
  const photo = typeof source === 'string' ? await loadImage(source) : source;
  st = { photo, frame: 'none', stickers: [], sel: null, onDone: opts.onDone };
  root._fill('frames'); root.querySelector('.dthumb[data-id=none]').classList.add('on');
  root.hidden = false; await redraw();
}

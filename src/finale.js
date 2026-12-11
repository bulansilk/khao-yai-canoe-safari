// finale.js — หน้าจบทริป "ฉากโชว์อำลา" (finale show): ภาพเต็มจอ (finale_show_cute / _real ตามสไตล์ที่ผู้เล่นเลือก) + ข้อความอำลา + สถิติทริป
//   น่ารัก = เวทีสัตว์โชว์ → พลุ + หิ่งห้อยลอย · สมจริง = ท่าไม้ยามค่ำ → หิ่งห้อยลอยอย่างเดียว (พลุไม่เข้ากับภาพ) · ปิดแอนิเมชันถ้าเครื่องตั้ง "ลดการเคลื่อนไหว"
//   ปุ่ม: ถ่ายรูปกับฉากนี้ (Photo Spot ฉาก finale) · สรุปทริป · ใบประกาศ (ส่งอีเวนต์ 'kyc:trip' ให้ trip.js เปิดหน้า) · ปิด
//   เปิดจากปุ่ม "จบทริป" ในหน้าแผนที่ (trip.js ส่งอีเวนต์ 'kyc:finale') หรือปุ่มทดสอบ
import { SPECIES, guideData } from './guide.js';
import { playerName } from './trip.js';
import { openPhotoSpot } from './photospot.js';

const BASE = import.meta.env.BASE_URL;
const $ = (id) => document.getElementById(id);
let root = null, raf = 0, fx = null;
const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const styleNow = () => { try { return localStorage.getItem('kyc_style') === 'real' ? 'real' : 'cute'; } catch { return 'cute'; } };
const statsOf = () => { try { return JSON.parse(localStorage.getItem('kyc_stats')) || { photos: 0 }; } catch { return { photos: 0 }; } };

// ---------- เอฟเฟกต์: หิ่งห้อย + พลุ (canvas ทับภาพ) ----------
function startFx(style) {
  const c = $('finFx'), g = c.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const fit = () => { c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr); };
  fit();
  const Wd = () => c.width, Hd = () => c.height;
  const flies = Array.from({ length: style === 'real' ? 46 : 30 }, () => ({ x: Math.random(), y: 0.3 + Math.random() * 0.65, p: Math.random() * 6.28, s: 0.04 + Math.random() * 0.08, r: 2 + Math.random() * 3 }));
  const sparks = []; let next = 0.5, last = performance.now();
  const burst = () => {
    const cx = Wd() * (0.15 + Math.random() * 0.7), cy = Hd() * (0.06 + Math.random() * 0.26), hue = [30, 285, 340, 50, 190][Math.floor(Math.random() * 5)];
    for (let i = 0; i < 64; i++) { const a = (i / 64) * 6.283 + Math.random() * 0.1, sp = (0.25 + Math.random() * 0.2) * Wd() * 0.5; sparks.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, hue }); }
  };
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    if (root.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = now / 1000;
    g.clearRect(0, 0, Wd(), Hd()); g.globalCompositeOperation = 'lighter';
    for (const f of flies) {                                              // หิ่งห้อย: ลอยช้าๆ กะพริบ
      f.p += dt * (0.8 + f.s * 6); const x = (f.x + Math.sin(t * f.s + f.p) * 0.03) * Wd(), y = (f.y + Math.cos(t * f.s * 1.3 + f.p) * 0.02 - ((t * f.s * 0.05) % 1)) ;
      const yy = ((y % 1) + 1) % 1 * Hd(), a = 0.35 + 0.65 * Math.max(0, Math.sin(f.p * 2.2));
      const gr = g.createRadialGradient(x, yy, 0, x, yy, f.r * dpr * 5); gr.addColorStop(0, `rgba(255,240,150,${a})`); gr.addColorStop(1, 'rgba(255,220,100,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, yy, f.r * dpr * 5, 0, 6.283); g.fill();
    }
    if (style === 'cute' && !reduce()) {                                  // พลุ
      next -= dt; if (next <= 0) { burst(); next = 0.9 + Math.random() * 1.1; }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; s.life -= dt * 0.75; if (s.life <= 0) { sparks.splice(i, 1); continue; }
        s.vy += dt * Wd() * 0.18; s.vx *= 0.985; s.vy *= 0.985; s.x += s.vx * dt; s.y += s.vy * dt;
        g.fillStyle = `hsla(${s.hue},95%,65%,${s.life})`; g.beginPath(); g.arc(s.x, s.y, 2.6 * dpr * (0.5 + s.life), 0, 6.283); g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
  };
  fx = { fit }; window.addEventListener('resize', fit);
  cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(tick);
}
function stopFx() { cancelAnimationFrame(raf); raf = 0; if (fx) { window.removeEventListener('resize', fx.fit); fx = null; } }

// ---------- หน้า ----------
function build() {
  root = document.createElement('section'); root.id = 'pageFinale'; root.className = 'page finale'; root.hidden = true;
  root.innerHTML = `<div class="finBg" id="finBg"></div><canvas id="finFx"></canvas>
    <div class="finTop"><h2>ขอบคุณที่มาสำรวจเขาใหญ่ด้วยกัน</h2><p id="finSub"></p></div>
    <div class="finBottom"><div class="finStats" id="finStats"></div>
      <div class="finBtns"><button class="plank orange" id="finPhoto"><span>ถ่ายรูป</span></button><button class="plank green" id="finSummary"><span>สรุปทริป</span></button><button class="plank wood" id="finCert"><span>ใบประกาศ</span></button></div>
      <button class="finClose" id="finClose">ปิด</button></div>`;
  document.body.append(root);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'finClose') closeFinale();
    else if (b.id === 'finPhoto') openPhotoSpot('finale');
    else if (b.id === 'finSummary' || b.id === 'finCert') { closeFinale(); window.dispatchEvent(new CustomEvent('kyc:trip', { detail: b.id === 'finCert' ? 'pageCert' : 'pageSummary' })); }
  });
}
export function closeFinale() { if (!root) return; root.hidden = true; stopFx(); }
export function openFinale() {
  if (!root) build();
  const style = styleNow(), found = SPECIES.filter((s) => guideData()[s.id]).length, nm = playerName();
  $('finBg').style.backgroundImage = `url(${BASE}scenes/finale_show_${style}.jpg)`;
  $('finSub').innerHTML = (nm ? `<b>${nm.replace(/[<>&]/g, '')}</b><br>` : '') + (found ? `เจอสัตว์ป่า ${found} จาก ${SPECIES.length} ชนิด แล้วพบกันใหม่นะ` : 'แล้วพบกันใหม่ที่เขาใหญ่นะ');
  $('finStats').innerHTML = `<span>พบสัตว์ ${found}/${SPECIES.length} ชนิด</span><span>ถ่ายรูป ${statsOf().photos || 0} ครั้ง</span>`;
  root.dataset.style = style; root.hidden = false; root.classList.remove('in'); void root.offsetWidth; root.classList.add('in');
  startFx(style);
}
export function initFinale() { window.addEventListener('kyc:finale', openFinale); }

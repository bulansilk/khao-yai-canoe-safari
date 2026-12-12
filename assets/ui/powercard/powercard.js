// powercard.js — Khao Yai Canoe Safari: การ์ดพลัง (Power Card)
// No dependencies. Works on iPhone Safari 16+.
//
//   import { createPowerCard, rarityOf } from './powercard.js';
//   const card = createPowerCard(animal, { found: true, level: { tier: 1, title: 'ลูกเรือฝึกหัด', points: 120 }, total: 9 });
//   modal.appendChild(card.el);         // size it with CSS: .pc-wrap { width: min(84vw, 360px) }
//   card.reveal();                      // play the "new card!" unlock animation
//   card.flip();                        // turn over to the back / front
//   card.update(animal, { found });     // after the admin edits stats
//
// animal = { id, no, name, en, habitat: 'forest'|'water'|'grass'|'canopy', secret,
//            stats: { body, speed, smart, rare } (1-5), power: { name, desc }, fact, img }

const STAT_META = [
  { key: 'body', label: 'พลังกาย', icon: '💪', color: '#ff8a3d' },
  { key: 'speed', label: 'ความไว', icon: '⚡', color: '#ffc531' },
  { key: 'smart', label: 'ความฉลาด', icon: '🧠', color: '#ff7eb3' },
  { key: 'rare', label: 'ความหายาก', icon: '💎', color: '#4cc3ff' },
];
const HABITAT = {
  forest: { label: 'ป่าลึก', icon: '🌳', sky: ['#cfeec0', '#6fbf6b'], glow: '#eaffd0' },
  water: { label: 'ริมน้ำ', icon: '💧', sky: ['#c9f1f0', '#4fb7c2'], glow: '#e8fffb' },
  grass: { label: 'ทุ่งหญ้า', icon: '🌾', sky: ['#fff1bf', '#e6b74f'], glow: '#fffbe6' },
  canopy: { label: 'ยอดไม้', icon: '🍃', sky: ['#dff3c2', '#86c46a'], glow: '#f6ffe3' },
};
// rarity tier from the "rare" stat (and the secret flag)
export function rarityOf(a) {
  if (a.secret || a.stats.rare >= 5) return { id: 'legend', label: 'สัตว์ลับ', gems: 5 };
  if (a.stats.rare === 4) return { id: 'epic', label: 'หายากมาก', gems: 4 };
  if (a.stats.rare === 3) return { id: 'rare', label: 'หายาก', gems: 3 };
  return { id: 'common', label: 'พบบ่อย', gems: a.stats.rare };
}

const CSS = `
.pc-wrap{container-type:inline-size;width:100%;aspect-ratio:5/7.7;perspective:900px;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
.pc{position:relative;width:100%;height:100%;transform-style:preserve-3d;transition:transform .7s cubic-bezier(.2,.8,.2,1);transform:rotateY(calc(var(--ry,0deg) + var(--flip,0deg))) rotateX(var(--rx,0deg));font-family:var(--pc-font,'Kanit','Sukhumvit Set','Noto Sans Thai',system-ui,sans-serif);color:#3b2714}
.pc.is-flipped{--flip:180deg}
.pc.is-tilting{transition:transform .08s linear}
.pc-face{position:absolute;inset:0;border-radius:5.5cqw;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
/* ---------- frame by rarity ---------- */
.pc-front{padding:2.6cqw;background:var(--frame);box-shadow:0 2.4cqw 0 var(--frame-dark),0 4cqw 7cqw rgba(40,20,5,.45)}
.pc[data-r=common]{--frame:linear-gradient(160deg,#c58a4f,#8f5a2c 55%,#6e4220);--frame-dark:#4f2f14;--accent:#8f5a2c;--chip:#f2a93b}
.pc[data-r=rare]{--frame:linear-gradient(160deg,#7fd9c4,#2e9e8f 55%,#1d6e66);--frame-dark:#134b45;--accent:#1f7f74;--chip:#3cc0a8}
.pc[data-r=epic]{--frame:linear-gradient(160deg,#c9a6ff,#8a5fd6 55%,#5d3aa3);--frame-dark:#3d2470;--accent:#6b46b8;--chip:#a77bff}
.pc[data-r=legend]{--frame:linear-gradient(160deg,#fff2a8,#f4c23b 30%,#d48b12 60%,#ffe27a 80%,#b46a08);--frame-dark:#7a4404;--accent:#b86f05;--chip:#f4b81e}
.pc-in{position:relative;height:100%;border-radius:3.6cqw;background:#fff8e8 radial-gradient(circle at 50% 0,#fffdf6,#fbeed2 70%);display:flex;flex-direction:column;padding:2.6cqw 3.2cqw 2.4cqw;box-shadow:inset 0 0 0 .8cqw rgba(255,255,255,.55),inset 0 0 0 1.3cqw rgba(0,0,0,.08)}
/* ---------- header ---------- */
.pc-head{display:flex;align-items:center;gap:2cqw;margin-bottom:1.8cqw}
.pc-no{flex:none;width:10.5cqw;height:10.5cqw;border-radius:50%;background:var(--accent);color:#fff;display:grid;place-items:center;font-weight:800;font-size:3.6cqw;box-shadow:0 .8cqw 0 rgba(0,0,0,.25),inset 0 0 0 .7cqw rgba(255,255,255,.35)}
.pc-title{flex:1;min-width:0;line-height:1.05}
.pc-name{font-weight:800;font-size:8.6cqw;color:#2f6b25;letter-spacing:.2cqw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-en{font-weight:500;font-size:3.1cqw;color:#9a7a55;margin-top:.4cqw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-gems{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:.6cqw}
.pc-gems i{font-style:normal;font-size:3cqw;font-weight:700;color:#fff;background:var(--chip);border-radius:99px;padding:.2cqw 2.2cqw .5cqw;box-shadow:0 .6cqw 0 rgba(0,0,0,.2)}
.pc-gems b{display:flex;gap:.5cqw}
.pc-gems b span{width:2.6cqw;height:2.6cqw;transform:rotate(45deg);border-radius:.5cqw;background:#e5d6bb;box-shadow:inset 0 0 0 .35cqw rgba(0,0,0,.08)}
.pc-gems b span.on{background:linear-gradient(135deg,#bff2ff,#38b6ff);box-shadow:0 0 1.4cqw #7fd6ff}
.pc[data-r=legend] .pc-gems b span.on{background:linear-gradient(135deg,#fff5b0,#f2a812);box-shadow:0 0 1.6cqw #ffd25a}
/* ---------- art ---------- */
.pc-art{position:relative;flex:none;height:40%;border-radius:4cqw;background:radial-gradient(circle at 50% 38%,var(--glow) 0,var(--sky1) 38%,var(--sky2) 100%);box-shadow:inset 0 0 0 1cqw rgba(255,255,255,.6),inset 0 -6cqw 8cqw rgba(0,60,20,.18),0 1cqw 0 rgba(90,60,20,.25);overflow:visible}
.pc-art-clip{position:absolute;inset:0;border-radius:4cqw;overflow:hidden}
.pc-rays{position:absolute;left:50%;top:40%;width:150%;aspect-ratio:1;translate:-50% -50%;background:repeating-conic-gradient(from 0deg,rgba(255,255,255,.38) 0 9deg,transparent 9deg 22deg);mask:radial-gradient(circle,#000 10%,transparent 62%);-webkit-mask:radial-gradient(circle,#000 10%,transparent 62%);animation:pc-spin 26s linear infinite}
@keyframes pc-spin{to{rotate:360deg}}
.pc-ground{position:absolute;left:0;right:0;bottom:0;height:28%;background:radial-gradient(120% 100% at 50% 100%,rgba(70,120,40,.55),transparent 70%)}
.pc-leaf{position:absolute;width:16cqw;height:16cqw;background:radial-gradient(circle at 30% 30%,#9fdc6a,#3f8f34 70%);border-radius:0 100% 0 100%;opacity:.9}
.pc-leaf.l1{left:-4cqw;bottom:-4cqw;rotate:10deg}.pc-leaf.l2{right:-5cqw;top:-5cqw;rotate:190deg;width:13cqw;height:13cqw}
.pc-animal{position:absolute;left:3%;bottom:5%;width:94%;height:100%;object-fit:contain;object-position:50% 100%;filter:drop-shadow(0 1.4cqw 1.2cqw rgba(30,40,10,.35));transform-origin:50% 100%;animation:pc-breathe 3.4s ease-in-out infinite;pointer-events:none}
@keyframes pc-breathe{50%{transform:scale(1.025,0.985)}}
.pc-shadow{position:absolute;left:24%;bottom:3%;width:52%;height:7%;background:radial-gradient(closest-side,rgba(20,40,10,.4),transparent);border-radius:50%}
.pc-hab,.pc-found{position:absolute;bottom:2.2cqw;font-size:3.1cqw;font-weight:700;border-radius:99px;padding:.6cqw 2.4cqw .9cqw;box-shadow:0 .6cqw 0 rgba(0,0,0,.15)}
.pc-hab{left:2.4cqw;background:rgba(255,255,255,.9);color:#2f6b25}
.pc-found{right:2.4cqw;background:#5bb84a;color:#fff}
.pc-secret{position:absolute;left:0;right:0;margin:0 auto;width:max-content;top:2cqw;font-size:3.2cqw;font-weight:800;color:#fff;background:linear-gradient(#ff7a6b,#e0433a);border-radius:99px;padding:.4cqw 3cqw .7cqw;box-shadow:0 .7cqw 0 #8f2017;white-space:nowrap;z-index:3}
/* ---------- stats ---------- */
.pc-stats{margin-top:2.4cqw;display:grid;gap:.9cqw}
.pc-stat{display:grid;grid-template-columns:6.4cqw 19.5cqw 1fr 3cqw;align-items:center;gap:1.3cqw;font-size:3.4cqw;white-space:nowrap;font-weight:700}
.pc-stat .ic{width:6.4cqw;height:6.4cqw;border-radius:50%;display:grid;place-items:center;font-size:3.6cqw;background:#fff;box-shadow:inset 0 0 0 .5cqw var(--c),0 .5cqw 0 rgba(0,0,0,.1)}
.pc-pips{display:flex;gap:1cqw}
.pc-pips span{flex:1;height:3.1cqw;border-radius:99px;background:#eadcc2;box-shadow:inset 0 .4cqw 0 rgba(0,0,0,.08)}
.pc-pips span.on{background:linear-gradient(var(--c2),var(--c));box-shadow:inset 0 .5cqw 0 rgba(255,255,255,.55),0 .3cqw 0 rgba(0,0,0,.15);transform-origin:left;animation:pc-pip .45s cubic-bezier(.3,1.6,.5,1) both;animation-delay:calc(var(--i) * 60ms + var(--d,0ms))}
@keyframes pc-pip{from{transform:scaleX(0)}}
.pc-stat .n{text-align:right;color:#8a6a44;font-size:3.4cqw}
/* ---------- power ---------- */
.pc-power{margin-top:2.2cqw;background:linear-gradient(#f1fbe4,#e2f3cc);border:.6cqw solid #8cc96a;border-radius:3cqw;padding:1.6cqw 2.6cqw 1.9cqw;position:relative}
.pc-power h4{margin:0;font-size:3.7cqw;font-weight:800;color:#2f7a28;display:flex;align-items:center;gap:1.2cqw}
.pc-power h4 em{font-style:normal;color:#e07a10}
.pc-power p{margin:.5cqw 0 0;font-size:3.2cqw;line-height:1.35;font-weight:500;color:#3f4a2a}
.pc-fact{margin:1.4cqw .4cqw 1.2cqw;font-size:3cqw;line-height:1.35;color:#6b5434;font-weight:500;display:flex;gap:1.2cqw}
.pc-fact b{flex:none;color:#c46a12}
.pc-foot{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:2.9cqw;font-weight:700;color:#8a6a44;border-top:.4cqw dashed #e2cfa9;padding-top:1.4cqw}
.pc-foot .lv{display:flex;align-items:center;gap:1cqw}
.pc-foot .lv span{background:var(--accent);color:#fff;border-radius:99px;padding:.1cqw 1.8cqw .4cqw}
/* ---------- holo shine (legend) + glare (all) ---------- */
.pc-glare{position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(circle at var(--gx,50%) var(--gy,30%),rgba(255,255,255,.45),transparent 45%);mix-blend-mode:soft-light;opacity:var(--go,.0);transition:opacity .3s}
.pc[data-r=legend] .pc-holo{position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(115deg,transparent 20%,rgba(255,120,200,.28) 35%,rgba(255,240,120,.32) 45%,rgba(120,255,220,.3) 55%,rgba(120,160,255,.28) 65%,transparent 80%);background-size:260% 260%;background-position:var(--hx,30%) var(--hy,30%);mix-blend-mode:color-dodge;opacity:.55;animation:pc-holo 5s ease-in-out infinite}
@keyframes pc-holo{50%{background-position:80% 70%}}
.pc[data-r=legend] .pc-front:after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(100deg,transparent 40%,rgba(255,255,255,.7) 50%,transparent 60%) no-repeat;background-size:250% 100%;animation:pc-sweep 3.6s ease-in-out infinite}
@keyframes pc-sweep{0%{background-position:150% 0}55%,100%{background-position:-60% 0}}
/* ---------- locked ---------- */
.pc.is-locked .pc-animal{filter:brightness(0) opacity(.55);animation:none}
.pc.is-locked .pc-rays{display:none}
.pc.is-locked .pc-art{--sky1:#d9cfbf!important;--sky2:#a99a83!important;--glow:#efe7da!important}
.pc.is-locked .pc-name{color:#8a7a66}
.pc.is-locked .pc-pips span.on{background:#cdbd9f;box-shadow:none;animation:none}
.pc.is-locked .pc-stat .n{color:transparent}
.pc.is-locked .pc-stat .n:after{content:'?';color:#a8916f;position:relative;left:-1.2cqw}
.pc.is-locked .pc-power{filter:grayscale(1);opacity:.7}
/* ---------- back ---------- */
.pc-back{transform:rotateY(180deg);background:#6e4220;box-shadow:0 2.4cqw 0 #4f2f14,0 4cqw 7cqw rgba(40,20,5,.45);display:grid;place-items:center}
.pc-back:before{content:'';position:absolute;inset:2.6cqw;border-radius:3.6cqw;background:repeating-linear-gradient(90deg,rgba(255,255,255,.05) 0 1.4cqw,transparent 1.4cqw 3.6cqw),repeating-radial-gradient(circle at 50% 50%,#2f7a3a 0 4cqw,#3f9149 4cqw 8cqw);box-shadow:inset 0 0 0 1cqw #f2a93b,inset 0 0 0 2cqw #3b2714}
.pc-back .logo{position:relative;width:70%;filter:drop-shadow(0 1.6cqw 1.2cqw rgba(0,0,0,.4))}
.pc-back .q{position:absolute;bottom:9%;font-weight:800;font-size:4.2cqw;color:#fff7dc;text-shadow:0 .5cqw 0 #3b2714}
/* ---------- reveal ---------- */
.pc-burst{position:absolute;inset:-25%;pointer-events:none;background:repeating-conic-gradient(rgba(255,230,120,.75) 0 7deg,transparent 7deg 18deg);mask:radial-gradient(circle,#000 18%,transparent 60%);-webkit-mask:radial-gradient(circle,#000 18%,transparent 60%);opacity:0;transform:translateZ(-1px)}
.pc-wrap.revealing .pc-burst{animation:pc-burst 1.6s ease-out forwards}
@keyframes pc-burst{0%{opacity:0;scale:.4;rotate:0deg}25%{opacity:1}100%{opacity:0;scale:1.25;rotate:60deg}}
.pc-wrap.revealing .pc{animation:pc-reveal 1.2s cubic-bezier(.2,.9,.2,1) both}
@keyframes pc-reveal{0%{transform:rotateY(540deg) scale(.4) translateY(30%)}70%{transform:rotateY(-12deg) scale(1.06)}100%{transform:none}}
.pc-confetti{position:absolute;left:50%;top:40%;width:2.4cqw;height:1.4cqw;border-radius:.4cqw;pointer-events:none;animation:pc-conf 1.4s cubic-bezier(.2,.7,.4,1) forwards}
@keyframes pc-conf{to{transform:translate(var(--x),var(--y)) rotate(var(--r));opacity:0}}
@media (prefers-reduced-motion:reduce){.pc-rays,.pc-animal,.pc-holo,.pc-front:after{animation:none!important}}
`;
let cssDone = false;
function injectCSS() { if (cssDone) return; const s = document.createElement('style'); s.id = 'powercard-css'; s.textContent = CSS; document.head.appendChild(s); cssDone = true; }
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lighten = (hex) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.min(255, v + 70); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

function frontHTML(a, o) {
  const r = rarityOf(a), h = HABITAT[a.habitat] || HABITAT.forest, found = o.found !== false;
  const gems = Array.from({ length: 5 }, (_, i) => `<span class="${i < r.gems ? 'on' : ''}"></span>`).join('');
  const stats = STAT_META.map((m, si) => {
    const v = Math.max(0, Math.min(5, a.stats[m.key] | 0));
    const pips = Array.from({ length: 5 }, (_, i) => `<span class="${i < v ? 'on' : ''}" style="--i:${i + si * 2}"></span>`).join('');
    return `<div class="pc-stat" style="--c:${m.color};--c2:${lighten(m.color)}"><span class="ic">${m.icon}</span><span>${m.label}</span><span class="pc-pips">${pips}</span><span class="n">${v}</span></div>`;
  }).join('');
  const lv = o.level ? `<span class="lv"><span>Lv.${esc(o.level.tier)}</span>${esc(o.level.title)}</span><span>${esc(o.level.points)} แต้ม</span>` : `<span>${esc(r.label)}</span><span>Khao Yai Canoe Safari</span>`;
  return `
  <div class="pc-in">
    <div class="pc-head">
      <div class="pc-no">${String(a.no).padStart(2, '0')}</div>
      <div class="pc-title"><div class="pc-name">${found ? esc(a.name) : '???'}</div><div class="pc-en">${found ? esc(a.en) : 'ยังไม่ค้นพบ'}</div></div>
      <div class="pc-gems"><i>${esc(r.label)}</i><b>${gems}</b></div>
    </div>
    <div class="pc-art" style="--sky1:${h.sky[0]};--sky2:${h.sky[1]};--glow:${h.glow}">
      <div class="pc-art-clip"><div class="pc-rays"></div><div class="pc-ground"></div><div class="pc-leaf l1"></div><div class="pc-leaf l2"></div><div class="pc-shadow"></div></div>
      <img class="pc-animal" src="${esc(a.img)}" alt="${found ? esc(a.name) : 'สัตว์ที่ยังไม่ค้นพบ'}" draggable="false">
      ${a.secret ? '<div class="pc-secret">★ สัตว์ลับ ★</div>' : ''}
      <span class="pc-hab">${h.icon} ${h.label}</span>
      ${found ? '<span class="pc-found">✓ เจอแล้ว</span>' : ''}
    </div>
    <div class="pc-stats">${stats}</div>
    <div class="pc-power"><h4>✨ พลังพิเศษ: <em>${found ? esc(a.power.name) : '???'}</em></h4><p>${found ? esc(a.power.desc) : 'ออกตามหาสัตว์ตัวนี้ในคลองเรือเก่า เพื่อปลดล็อกพลังพิเศษ'}</p></div>
    ${found && a.fact ? `<div class="pc-fact"><b>💡 รู้ไหม?</b><span>${esc(a.fact)}</span></div>` : ''}
    <div class="pc-foot">${lv}</div>
  </div>
  <div class="pc-holo"></div><div class="pc-glare"></div>`;
}

export function createPowerCard(animal, opts = {}) {
  injectCSS();
  const wrap = document.createElement('div'); wrap.className = 'pc-wrap';
  wrap.innerHTML = `<div class="pc-burst"></div><div class="pc"><div class="pc-face pc-front"></div><div class="pc-face pc-back"><img class="logo" src="${esc(opts.logo || 'img/logo.webp')}" alt=""><div class="q">แตะเพื่อพลิกการ์ด</div></div></div>`;
  const pc = wrap.querySelector('.pc'), front = wrap.querySelector('.pc-front');
  let a = animal, o = { ...opts };
  function render() {
    pc.dataset.r = rarityOf(a).id; pc.classList.toggle('is-locked', o.found === false);
    front.innerHTML = frontHTML(a, o);
  }
  render();
  // tap to flip (unless disabled)
  if (o.flipOnTap !== false) wrap.addEventListener('click', () => api.flip());
  // tilt + glare follow the finger / mouse
  let raf = 0;
  const tilt = (x, y) => { // x,y in -1..1
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      pc.style.setProperty('--ry', `${x * 12}deg`); pc.style.setProperty('--rx', `${-y * 10}deg`);
      pc.style.setProperty('--gx', `${50 + x * 40}%`); pc.style.setProperty('--gy', `${40 + y * 40}%`); pc.style.setProperty('--go', '1');
      pc.style.setProperty('--hx', `${50 + x * 50}%`); pc.style.setProperty('--hy', `${50 + y * 50}%`);
    });
  };
  const untilt = () => { pc.classList.remove('is-tilting'); for (const k of ['--ry', '--rx']) pc.style.setProperty(k, '0deg'); pc.style.setProperty('--go', '0'); };
  wrap.addEventListener('pointermove', (e) => { const b = wrap.getBoundingClientRect(); pc.classList.add('is-tilting'); tilt(((e.clientX - b.left) / b.width) * 2 - 1, ((e.clientY - b.top) / b.height) * 2 - 1); });
  wrap.addEventListener('pointerleave', untilt);
  const api = {
    el: wrap,
    flip(v) { pc.classList.toggle('is-flipped', v); },
    update(next, nextOpts = {}) { a = next || a; Object.assign(o, nextOpts); render(); },
    reveal() {
      wrap.classList.remove('revealing'); void wrap.offsetWidth; wrap.classList.add('revealing');
      pc.style.setProperty('--d', '900ms');
      const colors = ['#ff8a3d', '#ffc531', '#ff7eb3', '#4cc3ff', '#7cd35a', '#fff'];
      setTimeout(() => {
        for (let i = 0; i < 36; i++) {
          const c = document.createElement('i'); c.className = 'pc-confetti';
          const ang = Math.random() * Math.PI * 2, d = 40 + Math.random() * 60;
          c.style.cssText = `background:${colors[i % colors.length]};--x:${Math.cos(ang) * d}cqw;--y:${Math.sin(ang) * d - 20}cqw;--r:${Math.random() * 720 - 360}deg`;
          wrap.appendChild(c); setTimeout(() => c.remove(), 1500);
        }
      }, 650);
      setTimeout(() => { wrap.classList.remove('revealing'); pc.style.removeProperty('--d'); }, 1700);
    },
    destroy() { wrap.remove(); },
  };
  return api;
}

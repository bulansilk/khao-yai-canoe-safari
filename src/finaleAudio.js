// finaleAudio.js — เสียงของโชว์อำลา สังเคราะห์ด้วย WebAudio (ยังไม่มีไฟล์เสียงจริงในโปรเจกต์): เพลงเบาๆ · เสียงประจำตัวสัตว์ · เสียงพลุ · เสียงชัตเตอร์
//   ถ้ามีไฟล์เสียงจริง วางที่ public/sounds/<ชื่อ>.mp3 (ชื่อ: music, elephant, gaur, deer, tiger, hornbill, macaque, takong, gibbon, firework, shutter) — จะใช้ไฟล์แทนเสียงสังเคราะห์อัตโนมัติ
//   ต้องเรียก unlock() จากการแตะของผู้เล่น (iOS บังคับ) ก่อนเล่นเสียงใดๆ
const BASE = import.meta.env.BASE_URL;
let ctx = null, master = null, musicNodes = null;
const buffers = {};                                   // ชื่อ → AudioBuffer | null (ไม่มีไฟล์)

export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    if (!master) { master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination); }
  } catch { ctx = null; }
  return !!ctx;
}
async function fileFor(name) {
  if (name in buffers) return buffers[name];
  buffers[name] = null;
  try {
    const r = await fetch(`${BASE}sounds/${name}.mp3`); if (!r.ok) return null;
    const ct = r.headers.get('content-type') || ''; if (ct.includes('text/html')) return null;        // เซิร์ฟเวอร์ตอบหน้าเว็บแทนไฟล์
    buffers[name] = await ctx.decodeAudioData(await r.arrayBuffer());
  } catch { buffers[name] = null; }
  return buffers[name];
}
export async function preload(names) { if (ctx) await Promise.all(names.map(fileFor)); }
function playFile(name, vol = 1) {
  const b = buffers[name]; if (!b || !ctx) return false;
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(master); s.start(); return true;
}
function noise(dur, filterType, f0, f1, vol, q = 1) {
  const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  src.buffer = buf; f.type = filterType; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  g.gain.value = vol; src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
function tone(type, f0, f1, dur, vol, delay = 0, vib = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.06, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 7; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

// เสียงประจำตัวสัตว์ (ประมาณด้วยโทนสังเคราะห์ ให้ได้อารมณ์ ไม่ใช่เสียงจริง)
const VOICES = {
  elephant: () => { tone('sawtooth', 280, 520, 0.35, 0.16, 0, 8); tone('sawtooth', 520, 300, 0.55, 0.14, 0.3, 10); },
  gaur: () => { tone('sawtooth', 120, 85, 0.9, 0.18, 0, 4); tone('square', 240, 170, 0.8, 0.05); },
  deer: () => { tone('square', 430, 360, 0.18, 0.08); tone('square', 400, 330, 0.2, 0.07, 0.22); },
  tiger: () => { noise(0.9, 'lowpass', 500, 120, 0.5); tone('sawtooth', 95, 60, 0.9, 0.16, 0, 14); },
  hornbill: () => { tone('square', 720, 520, 0.12, 0.1); tone('square', 760, 540, 0.12, 0.1, 0.17); tone('square', 700, 480, 0.18, 0.1, 0.34); },
  macaque: () => { for (let i = 0; i < 5; i++) tone('sine', 900 + (i % 2) * 220, 700, 0.07, 0.1, i * 0.1); },
  takong: () => { for (let i = 0; i < 3; i++) noise(0.05, 'bandpass', 2400, 1800, 0.35, 4); },
  gibbon: () => { tone('sine', 520, 1500, 0.55, 0.14, 0, 10); tone('sine', 1500, 700, 0.5, 0.12, 0.5, 10); },
};
export async function voice(name) {
  if (!ctx) return; await fileFor(name);
  if (!playFile(name, 0.9) && VOICES[name]) VOICES[name]();
}
export function firework() {
  if (!ctx) return;
  if (buffers.firework && playFile('firework', 0.8)) return;
  noise(0.15, 'highpass', 800, 1200, 0.3); tone('sine', 900, 120, 0.35, 0.12);                          // ยิงขึ้น
  noise(0.7, 'bandpass', 1800, 300, 0.45, 0.7);                                                         // ระเบิดแตกเป็นเสียงซ่า
}
export function shutter() {
  if (!ctx) return;
  if (buffers.shutter && playFile('shutter', 1)) return;
  noise(0.09, 'bandpass', 1800, 1400, 0.9, 0.8); tone('sine', 900, 260, 0.09, 0.25);
}
export function pop() { if (ctx) tone('sine', 700, 1100, 0.08, 0.1); }                                 // เสียงบอลลูนคำพูด

// เพลงเบาๆ: คอร์ด C–Am–F–G วนช้าๆ + โน้ตอาร์เปจจิโอเบาๆ (เป็นเพลงเรียบง่ายที่สร้างด้วยโค้ด ไม่ใช่ทำนองต้นฉบับ)
export function startMusic() {
  if (!ctx || musicNodes) return;
  fileFor('music').then((b) => {
    if (b) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0.25; s.connect(g); g.connect(master); s.start(); musicNodes = { stop: () => { try { s.stop(); } catch { /* ข้าม */ } } }; return; }
    const out = ctx.createGain(); out.gain.value = 0.0001; out.gain.linearRampToValueAtTime(0.1, ctx.currentTime + 3); out.connect(master);
    const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]], bar = 3.2;
    let stopped = false, step = 0;
    const play = () => {
      if (stopped) return; const t = ctx.currentTime, ch = chords[Math.floor(step / 4) % chords.length], note = ch[step % 3] * (step % 4 === 3 ? 2 : 1);
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = note;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + bar / 4 * 1.8);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + bar / 4 * 2);
      if (step % 4 === 0) for (const f of ch) { const p = ctx.createOscillator(), pg = ctx.createGain(); p.type = 'sine'; p.frequency.value = f / 2; pg.gain.setValueAtTime(0.0001, t); pg.gain.linearRampToValueAtTime(0.35, t + 0.6); pg.gain.linearRampToValueAtTime(0.0001, t + bar); p.connect(pg); pg.connect(out); p.start(t); p.stop(t + bar + 0.1); }
      step++; setTimeout(play, bar / 4 * 1000);
    };
    play();
    musicNodes = { stop: () => { stopped = true; try { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1); } catch { /* ข้าม */ } } };
  });
}
export function stopMusic() { if (musicNodes) { musicNodes.stop(); musicNodes = null; } }

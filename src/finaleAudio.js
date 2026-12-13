// finaleAudio.js — เสียงของโชว์อำลา สังเคราะห์ด้วย WebAudio (ยังไม่มีไฟล์เสียงจริงในโปรเจกต์): เพลงเบาๆ · เสียงประจำตัวสัตว์ · เสียงพลุ · เสียงชัตเตอร์
//   ถ้ามีไฟล์เสียงจริง วางที่ public/sounds/<ชื่อ>.mp3 (ชื่อ: music, elephant, gaur, deer, tiger, hornbill, macaque, takong, gibbon, firework, shutter) — จะใช้ไฟล์แทนเสียงสังเคราะห์อัตโนมัติ
//   ต้องเรียก unlock() จากการแตะของผู้เล่น (iOS บังคับ) ก่อนเล่นเสียงใดๆ
const BASE = import.meta.env.BASE_URL;
let ctx = null, master = null, musicNodes = null;
const buffers = {};                                   // ชื่อ → AudioBuffer | null (ไม่มีไฟล์)

// iPhone: เสียง WebAudio ถูกปิดเงียบเมื่อสวิตช์โหมดเงียบข้างเครื่องเปิดอยู่ (ต่างจากวิดีโอ/เพลงทั่วไป) — ให้เบราว์เซอร์ใช้เซสชันเสียงแบบ "เล่นเพลง" แทน:
//   (1) navigator.audioSession.type = 'playback' (Safari 16.4+)  (2) เล่นเสียงเงียบวนซ้ำด้วย <audio> (วิธีสำรองสำหรับรุ่นเก่า) — ต้องเรียกในจังหวะที่ผู้เล่นแตะ
const SILENT_WAV = 'data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
let silent = null;
export function playbackSession() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ข้าม */ }
  try { if (!silent) { silent = new Audio(SILENT_WAV); silent.loop = true; } silent.play().catch(() => {}); } catch { /* ข้าม */ }
}
export function releaseSession() { try { if (silent) silent.pause(); if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch { /* ข้าม */ } }
export const state = () => (ctx ? ctx.state : 'none');

export function unlock() {
  playbackSession();
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    if (!master) {
      master = ctx.createGain(); master.gain.value = 1.0;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6;          // กันเสียงแตกเมื่อหลายเสียงซ้อนกัน
      master.connect(comp); comp.connect(ctx.destination);
    }
  } catch { ctx = null; }
  return !!ctx;
}
// ชื่อเสียงของโชว์ → ไฟล์จริงใน public/sounds (ถ้าไม่มีไฟล์ ใช้เสียงสังเคราะห์ด้านล่างแทน)
const ALIAS = { elephant: 'elephant_voice', gaur: 'gaur_voice', deer: 'deer_voice', tiger: 'tiger_voice', hornbill: 'hornbill_call', macaque: 'macaque_voice', takong: 'takong_voice', gibbon: 'gibbon_voice' };
async function fileFor(name) {
  if (name in buffers) return buffers[name];
  buffers[name] = null;
  try {
    const r = await fetch(`${BASE}sounds/${ALIAS[name] || name}.mp3`); if (!r.ok) return null;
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
const LOUD = 2.4;                                    // เสียงสังเคราะห์ตั้งไว้เบา ฟังบนลำโพงมือถือแทบไม่ได้ยิน → คูณขึ้น (มีคอมเพรสเซอร์กันแตก)
function noise(dur, filterType, f0, f1, vol, q = 1, dest = null, at = 0) {
  const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = at || ctx.currentTime;
  src.buffer = buf; f.type = filterType; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  g.gain.value = vol * LOUD; src.connect(f); f.connect(g); g.connect(dest || master); src.start(t);
}
function tone(type, f0, f1, dur, vol, delay = 0, vib = 0, dest = null) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * LOUD, t + Math.min(0.06, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 7; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
  o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.05);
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
export function splash() { if (ctx) { noise(0.35, 'bandpass', 1800, 600, 0.35, 0.8); tone('sine', 520, 220, 0.18, 0.06); } }       // เสียงน้ำพ่นของช้าง
export function pop() { if (ctx) tone('sine', 700, 1100, 0.08, 0.1); }                                 // เสียงบอลลูนคำพูด

// ---------- เพลง + นาฬิกาจังหวะ ----------
// เพลงสังเคราะห์ 96 BPM: เบสคอร์ด C–Am–F–G + อาร์เปจจิโอ + กลองเบาๆ (บีต 1 และ 3) + ชูเกอร์ทุกครึ่งบีต — ตั้งเวลาโน้ตแม่นด้วยเวลาของ AudioContext
//   beat() ให้จังหวะแก่ภาพ: { phase 0–1 ในบีตปัจจุบัน, index บีตที่เท่าไร, level ความดังเพลง 0–1 } → สัตว์ในโชว์กระโดด/โยกตามบีต
//   ถ้ามีไฟล์ music.mp3 จริง: ไม่รู้จังหวะ → ตรวจหาจังหวะจากพลังเสียง (ขอบความดังพุ่ง) แล้วประมาณช่วงห่างบีตเอง
const BPM = 96, BEAT = 60 / BPM;
let musicBus = null, analyser = null, musicStart = 0, schedTimer = 0, fileMusic = false;
const lvBuf = new Float32Array(512);
function musicLevel() {
  if (!analyser) return 0; analyser.getFloatTimeDomainData(lvBuf);
  let sum = 0; for (let i = 0; i < lvBuf.length; i++) sum += lvBuf[i] * lvBuf[i];
  return Math.min(1, Math.sqrt(sum / lvBuf.length) * 5);
}
const onset = { avg: 0.05, last: 0, interval: 0.6, idx: 0 };
export function beat() {
  const lv = musicLevel();
  if (fileMusic) {                                                       // ไฟล์เพลงจริง: ตรวจหาจังหวะจากพลังเสียง
    const now = performance.now() / 1000;
    onset.avg += (lv - onset.avg) * 0.04;
    if (lv > onset.avg * 1.35 && lv > 0.05 && now - onset.last > 0.28) { if (onset.last) onset.interval += ((now - onset.last) - onset.interval) * 0.2; onset.last = now; onset.idx++; }
    const phase = Math.min(1, (now - onset.last) / Math.max(0.3, Math.min(1.1, onset.interval)));
    return { phase, index: onset.idx, level: lv };
  }
  // ยังไม่มีเสียง / AudioContext ถูกบล็อก (iPhone: เวลาของ AudioContext ที่ถูกพักจะ "หยุดเดิน") → ใช้นาฬิกาเวลาแทน ให้สัตว์ยังขยับตามจังหวะเดียวกัน
  const t = (musicStart && ctx && ctx.state === 'running') ? ctx.currentTime - musicStart : performance.now() / 1000;
  const b = Math.max(0, t) / BEAT;
  return { phase: b - Math.floor(b), index: Math.floor(b), level: lv };
}
export const bpm = () => BPM;
const CHORDS = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
function scheduleBeat(i) {
  const t = musicStart + i * BEAT, d = t - ctx.currentTime, ch = CHORDS[Math.floor(i / 4) % 4], step = i % 4, dst = musicBus;
  tone('triangle', ch[(i * 2) % 3] * (step % 2 ? 2 : 1), ch[(i * 2) % 3] * (step % 2 ? 2 : 1), BEAT * 1.3, 0.2, d, 0, dst);        // อาร์เปจจิโอ
  tone('triangle', ch[(i * 2 + 1) % 3] * 2, ch[(i * 2 + 1) % 3] * 2, BEAT * 0.8, 0.1, d + BEAT / 2, 0, dst);                          // โน้ตครึ่งบีต
  if (step % 2 === 0) { tone('sine', 150, 48, 0.16, 0.5, d, 0, dst); tone('triangle', ch[0] / 2, ch[0] / 2, BEAT * 1.7, 0.3, d, 0, dst); }   // กลองใหญ่ + เบส
  noise(0.04, 'highpass', 6500, 6000, 0.07, 1, dst, t); noise(0.04, 'highpass', 6500, 6000, 0.05, 1, dst, t + BEAT / 2);               // ชูเกอร์
  if (step === 0) for (const f of ch) tone('sine', f / 2, f / 2, BEAT * 4, 0.1, d, 0, dst);                                           // แพดคอร์ด
}
export function startMusic() {
  if (!ctx || musicNodes) return;
  musicBus = ctx.createGain(); musicBus.gain.value = 0.0001; musicBus.gain.linearRampToValueAtTime(0.7, ctx.currentTime + 2.5); musicBus.connect(master);
  analyser = ctx.createAnalyser(); analyser.fftSize = 1024; musicBus.connect(analyser);
  fileFor('music').then((b) => {
    if (musicNodes) return;
    if (b) {                                                                                   // ไฟล์เพลงจริง
      fileMusic = true; const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(musicBus); s.start();
      musicNodes = { stop: () => { try { s.stop(); } catch { /* ข้าม */ } } }; return;
    }
    musicStart = ctx.currentTime + 0.15; let next = 0;
    const pump = () => { while (musicStart + next * BEAT < ctx.currentTime + 0.4) { scheduleBeat(next); next++; } };
    pump(); schedTimer = setInterval(pump, 120);
    musicNodes = { stop: () => { clearInterval(schedTimer); try { musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1); } catch { /* ข้าม */ } } };
  });
}
export function stopMusic() { if (musicNodes) { musicNodes.stop(); musicNodes = null; } musicStart = 0; fileMusic = false; setTimeout(releaseSession, 1200); }

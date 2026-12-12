// สร้าง data/animal-defaults.json จาก src/animals.js ของเกม (ค่าฝังที่ BL จูนไว้) — รันใหม่ทุกครั้งที่แก้ animals.js
const path = require('path'); const fs = require('fs'); const { pathToFileURL } = require('url');
(async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'animals.js')).href);
  const pick = (st) => ({ file: st.file, height: st.height, dist: st.dist, motion: st.motion });
  const sd = await import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'speciesData.js')).href);
  const cd = await import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'cards.js')).href);
  const out = { motions: Object.keys(m.MOTIONS), animals: {} };
  for (const [id, a] of Object.entries(m.ANIMALS)) {
    const sp = sd.BUILTIN_SPECIES.find((x) => x.id === id);
    out.animals[id] = { guide: sp ? { fact: sp.fact, cat: sp.cat, card: cd.CARDS[id], en: sp.en, habitat: sp.habitat, secret: sp.secret, no: sp.no } : null, name: a.name || id, sounds: a.sounds || {}, styles: Object.fromEntries(Object.entries(a.styles || {}).map(([k, v]) => [k, pick(v)])) };
  }
  // ไฟล์ที่มากับเกม (ให้เลือกในแอดมิน)
  const pub = path.join(__dirname, '..', '..', 'public');
  const ls = (d, re) => (fs.existsSync(path.join(pub, d)) ? fs.readdirSync(path.join(pub, d)).filter((f) => re.test(f)).sort() : []);
  out.builtin = { models: ls('models', /\.glb$/), sounds: ls('sounds', /\.(mp3|m4a)$/), ui: ls('ui', /\.png$/).map((f) => f.replace(/\.png$/, '')) };
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'animal-defaults.json'), JSON.stringify(out, null, 1));
  console.log('animals:', Object.keys(out.animals).join(','), '| models', out.builtin.models.length, 'sounds', out.builtin.sounds.length);
})();

// Packs public/flags and public/logos (hundreds of small files) into one file, data/assets.json,
// so the repository can be uploaded through the GitHub website (it accepts at most 100 files at a time).
// The build unpacks it automatically. Run after `npm run logos`: node build/pack-assets.mjs
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = {};
const walk = (dir, rel) => { for (const f of fs.readdirSync(dir)){ const p = `${dir}/${f}`, r = `${rel}/${f}`;
  if (fs.statSync(p).isDirectory()){ if (r !== 'logos/fav') walk(p, r); } else out[r] = fs.readFileSync(p).toString('base64'); } };
for (const d of ['flags', 'logos']) if (fs.existsSync(`${ROOT}/public/${d}`)) walk(`${ROOT}/public/${d}`, d);
fs.writeFileSync(`${ROOT}/data/assets.json`, JSON.stringify(out));
console.log(`data/assets.json: ${Object.keys(out).length} files`);

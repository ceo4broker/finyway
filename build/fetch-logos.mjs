// Copies all company logos from the old server (api.finyway.com) into public/logos, so the new site does not depend on it.
// Run once on your computer before switching servers, then commit public/logos:  npm run logos
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const s = JSON.parse(fs.readFileSync(`${ROOT}/data/state.json`, 'utf8'));
const jobs = [];
for (const b of s.banks || []) if (b.logo) jobs.push([`https://api.finyway.com/images/banks/logos/${b.logo}.webp`, `banks/${b.logo}.webp`]);
for (const [key, dir] of [['exch', 'exchanges'], ['conv', 'converters']]) for (const x of s[key] || []) if (x.logoUrl && x.logoUrl.includes('api.finyway.com')) jobs.push([x.logoUrl, `${dir}/${x.logoUrl.split('/').pop()}`]);
/* the Finyway logo itself (header) */
for (const f of ['finyway-logo.0sdjx243mo0j8.svg', 'finyway-logo-sm.0e-h90_8y51fw.svg']) jobs.push([`https://www.finyway.com/_next/static/immutable/media/${f}`, `../brand/${f}`]);
let ok = 0, fail = 0;
for (const [url, rel] of jobs){
  const f = `${ROOT}/public/logos/${rel}`; if (fs.existsSync(f)){ ok++; continue; }
  try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); ok++; }
  catch (e) { fail++; console.warn('failed', url, e.message); }
}
/* the arrow of the Finyway mark is one solid colour (the original file fades it to a pale blue on the right) */
for (const f of fs.readdirSync(`${ROOT}/public/brand`).filter(x => x.endsWith('.svg'))){ const p = `${ROOT}/public/brand/${f}`, t = fs.readFileSync(p, 'utf8'); if (t.includes('rgb(106,197,254)')) fs.writeFileSync(p, t.split('rgb(106,197,254)').join('rgb(66,143,210)')); }
console.log(`logos: ${ok} saved, ${fail} failed → public/logos`);

// Content for the app (dist/content/v1, written by the build): complete, absolute links, filters match facets, no partner links.
import fs from 'node:fs';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const D = 'dist/content/v1';
if (!fs.existsSync(`${D}/manifest.json`)) { console.log('SKIP app content (run the build first)'); process.exit(0); }
const J = p => JSON.parse(fs.readFileSync(`${D}/${p}`, 'utf8'));
const m = J('manifest.json');
ok(m.api === 1 && m.counts.banks > 0 && m.languages.includes('ru') && Object.keys(m.files).length >= 10, 'manifest: version, counts, languages, file hashes');
for (const k of ['banks', 'exchanges', 'converters']){
  const items = J(`${k}.json`).items, f = J(`filters/${k}.json`);
  ok(items.length === m.counts[k] && items.every(i => fs.existsSync(`${D}/${k}/${i.id}.json`)), `${k}: list and one file per company`);
  ok(items.every(i => !i.logo || /^https:\/\//.test(i.logo)) && items.every(i => !i.go || i.go.startsWith(`${m.site}/go/`)), `${k}: absolute logo links, "go" links through /go/`);
  const keys = f.filters.map(x => x.key);
  ok(keys.every(key => items.some(i => key in i.facets)), `${k}: every filter has facets on the companies`);
  const opt = f.filters.flatMap(x => x.kind === 'tree' ? x.options.flatMap(o => [o, ...(o.children || [])]).map(o => [x.key, o]) : x.options.map(o => [x.key, o]));
  ok(opt.every(([key, o]) => o.count === items.filter(i => (i.facets[key] || []).includes(o.value)).length), `${k}: option counts = companies matching on facets (the app filters like the site)`);
  ok(f.tabs[0].key === 'all' && f.tabs[0].count === items.length, `${k}: tabs with counts`);
}
const ex = J('filters/exchanges.json');
ok(ex.filters.some(x => x.key === 'crypto' && x.grouped && x.options.every(o => / /.test(o.value))) && !ex.filters.some(x => x.key === 'networks'), 'exchanges: crypto filter = coin + network only, no separate networks filter');
ok(J('exchanges.json').items.some(i => i.cryptoNetworks.includes('USDT TRC-20')), 'exchanges: coin + network pairs on companies');
/* partner links never reach the app files */
const st = JSON.parse(fs.readFileSync('data/state.json', 'utf8')), secrets = new Set();
const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)){ if (['partner', 'partnerOpen', 'aff', 'notes'].includes(k) && typeof v === 'string' && v.length > 8) secrets.add(v); else walk(v); } };
walk(st);
const all = []; const read = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => e.isDirectory() ? read(`${d}/${e.name}`) : all.push(fs.readFileSync(`${d}/${e.name}`, 'utf8'))); read(D);
const text = all.join('\n');
ok(secrets.size > 0 && [...secrets].every(s => !text.includes(s)), `no partner links or internal notes in ${all.length} app files (${secrets.size} checked)`);
ok(!/"(partner|partnerOpen|aff|notes|ratingBase|adj)"\s*:/.test(text), 'no internal fields in app files');
/* the site's font is served by the site itself (no Google Fonts: nothing sent to third parties when a page opens) */
{
  const home = fs.readFileSync('dist/en/index.html', 'utf8');
  ok(!/fonts\.(googleapis|gstatic)\.com/.test(home) && home.includes('/fonts/onest/onest.css') && fs.existsSync('dist/fonts/onest/onest-latin-wght-normal.woff2'), 'font Onest served from finyway.com, no Google Fonts');
}

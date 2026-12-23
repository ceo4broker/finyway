// Builds the static site for Cloudflare Pages: one pre-rendered HTML file per URL (same paths as finyway.com).
// Data: STATE_URL (the live admin API) or data/state.json.
import fs from 'node:fs';
import { ogPng } from './og.mjs'; import path from 'node:path';
import { openApp, settle } from './render.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = `${ROOT}/dist`, SITE = 'https://www.finyway.com', BUILD = Date.now().toString(36);
const t0 = Date.now();

let state = null;
if (process.env.STATE_URL){
  try {
    const r = await fetch(process.env.STATE_URL, { headers: process.env.STATE_TOKEN ? { authorization: `Bearer ${process.env.STATE_TOKEN}` } : {} });
    if (r.ok) state = await r.json(); else console.warn(`STATE_URL returned ${r.status}, using data/state.json`);
  } catch (e) { console.warn('STATE_URL unreachable, using data/state.json'); }
}
if (!state) state = JSON.parse(fs.readFileSync(`${ROOT}/data/state.json`, 'utf8'));
/* labels and links cleaned of HTML (same rules as the site and the admin API: functions/_lib.js sanData) */
const { sanData } = await import('../functions/_lib.js'); sanData(state);

/* fields that must never reach the public site */
const INTERNAL = ['partner', 'partnerOpen', 'aff', 'affp', 'notes', 'adjReason', 'adjUntil', 'source', 'ratingBase', 'adj', 'verified'];
const strip = o => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !INTERNAL.includes(k)).map(([k, v]) => [k, strip(v)])) : o;
const publicState = strip({ ...state, log: [], users: [], articles: (state.articles || []).filter(a => !['draft', 'author'].includes(a.status) && !(a.publishAt && Date.parse(a.publishAt) > Date.now())), reviews: Object.fromEntries(Object.entries(state.reviews || {}).map(([k, l]) => [k, l.filter(r => r.date !== 'Pending moderation')])) });

const src = fs.readFileSync(`${ROOT}/src/app.html`, 'utf8');
const css = src.match(/<style>([\s\S]*?)<\/style>/)[1];
const appJs = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
const themeJs = src.match(/<script>(try\{var t=localStorage[\s\S]*?)<\/script>/)[1];

fs.rmSync(OUT, { recursive: true, force: true });
const write = (rel, text) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const copyDir = (from, to) => { for (const e of fs.readdirSync(from, { withFileTypes: true })){ const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()){ fs.mkdirSync(b, { recursive: true }); copyDir(a, b); } else fs.copyFileSync(a, b); } };
/* flags and logos come packed in data/assets.json (see build/pack-assets.mjs): unpack the ones missing from public/ */
if (fs.existsSync(`${ROOT}/data/assets.json`)) for (const [rel, b64] of Object.entries(JSON.parse(fs.readFileSync(`${ROOT}/data/assets.json`, 'utf8')))){
  const p = `${ROOT}/public/${rel}`; if (!fs.existsSync(p)){ fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.from(b64, 'base64')); } }
fs.mkdirSync(OUT, { recursive: true }); copyDir(`${ROOT}/public`, OUT);
/* public/.well-known is a hidden folder and easy to lose when uploading through the GitHub website: write security.txt if it is missing */
if (!fs.existsSync(`${OUT}/.well-known/security.txt`)){ fs.mkdirSync(`${OUT}/.well-known`, { recursive: true });
  fs.writeFileSync(`${OUT}/.well-known/security.txt`, 'Contact: mailto:support@finyway.com\nExpires: 2027-12-01T00:00:00.000Z\nPreferred-Languages: en, ru\nCanonical: https://www.finyway.com/.well-known/security.txt\n'); }
/* favicon = logo variant B: the original mark (public/brand, from npm run logos) inside an outline circle */
const markFile = `${ROOT}/public/brand/finyway-logo-sm.0e-h90_8y51fw.svg`;
if (fs.existsSync(markFile)){
  const b64 = fs.readFileSync(markFile).toString('base64');
  write('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29.5" fill="#fff" stroke="#0F766F" stroke-width="5"/><image x="13" y="13" width="38" height="38" href="data:image/svg+xml;base64,${b64}" xlink:href="data:image/svg+xml;base64,${b64}"/></svg>`);
}
/* PNG icons for browsers and phones that do not use SVG favicons (Safari tabs, iOS home screen, Android) */
{
  const svgPath = fs.existsSync(`${OUT}/favicon.svg`) ? `${OUT}/favicon.svg` : `${ROOT}/public/favicon.svg`;
  const svg = fs.readFileSync(svgPath, 'utf8');
  const { Resvg } = await import('@resvg/resvg-js');
  const png = (size, bg) => new Resvg(svg, { fitTo: { mode: 'width', value: size }, background: bg || 'rgba(0,0,0,0)' }).render().asPng();
  write('favicon-32.png', png(32)); write('apple-touch-icon.png', png(180, '#ffffff')); write('icon-192.png', png(192, '#ffffff')); write('icon-512.png', png(512, '#ffffff'));
  write('site.webmanifest', JSON.stringify({ name: 'Finyway', short_name: 'Finyway', description: 'Compare banks, crypto exchanges and converters worldwide.', start_url: '/en', display: 'standalone', background_color: '#FFFFFF', theme_color: '#0F766F',
    icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 2));
}
write('assets/app.css', css);
const LOGO_BASES = { 'https://api.finyway.com/images/banks/logos/': '/logos/banks/', 'https://api.finyway.com/images/exchanges/logos/': '/logos/exchanges/', 'https://api.finyway.com/images/converters/logos/': '/logos/converters/', 'https://api.finyway.com/images/regulators/logos/': '/logos/regulators/' };
/* the mock-up's demo content (sample bloggers, articles, users) never ships in the public script */
let js = appJs.replace(/\/\* =+ DEMO CONTENT[\s\S]*?\/\* =+ END DEMO CONTENT =+ \*\//, '/* demo content removed at build */')
  .replace(/\/\* =+ DEMO CONV[\s\S]*?\/\* =+ END DEMO CONV =+ \*\//, 'let demoConvDone = true; const demoConv = () => {};');
js = js.replace(/^const USERS = \[\[.*?\]\];/m, 'const USERS = [];').replace("(!PROD ? 'Javier Navarro' : '')", "''");
if (/javier@finyway|Javier Navarro|anna@finyway/.test(js)) throw new Error('demo content left in app.js');
if (fs.existsSync(`${ROOT}/public/brand`)) LOGO_BASES['https://www.finyway.com/_next/static/immutable/media/'] = '/brand/';
/* country flags are served from the site itself (flag-icons 7.2.3, MIT, public/flags): no third-party CDN, nothing missing if the CDN is slow or blocked */
if (fs.existsSync(`${ROOT}/public/flags`)) LOGO_BASES['https://cdn.jsdelivr.net/npm/flag-icons@7.2.3/flags/4x3/'] = '/flags/';
if (fs.existsSync(`${ROOT}/public/logos`) || fs.existsSync(`${ROOT}/public/brand`)) for (const [from, to] of Object.entries(LOGO_BASES)) js = js.split(from).join(to);
/* partner links in the prototype data never go to the public script (they live in the database, Internal) */
js = js.replace(/const DB_PARTNERS = \{[\s\S]*?\};/, 'const DB_PARTNERS = {exchanges:{},converters:{}};');
/* the mock-up carries the logo files inline; the real site serves them from /logos */
js = js.replace(/const LOGO_DATA = \{[\s\S]*?\};\nconst logoSrc/, 'const LOGO_DATA = {};\nconst logoSrc');
/* the full logo is only a fallback for the mark; the mark itself is in public/brand */
if (fs.existsSync(`${ROOT}/public/brand/finyway-logo-sm.0e-h90_8y51fw.svg`) && !fs.existsSync(`${ROOT}/public/brand/finyway-logo.0sdjx243mo0j8.svg`)) js = js.split('finyway-logo.0sdjx243mo0j8.svg').join('finyway-logo-sm.0e-h90_8y51fw.svg');
let FAV_HAVE = [];
/* company site icons for companies without a logo file: saved once at build time into /logos/fav (cached in public/logos/fav),
   so visitors never load them from Google; a missing or default 16 px icon means initials are shown */
{
  const host = u => { try { return u ? new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '') : ''; } catch (e) { return ''; } };
  const doms = new Set([...Object.values(state.detail || {}).map(d => host(d.website)), ...(state.exch || []).map(i => host(i.site)), ...(state.conv || []).map(i => host(i.site)), ...(state.banks || []).map(b => host(b.site || b.website)), ...(await import('../functions/_defi_list.js')).DEFI_LIST.map(p => host(p.url)), ...(state.regs || []).map(r => host(r.site))].filter(Boolean));
  const cache = `${ROOT}/public/logos/fav`; fs.mkdirSync(cache, { recursive: true });
  const todo = process.env.FETCH_FAVICONS === '0' ? [] : [...doms].filter(d => !fs.existsSync(`${cache}/${d}.png`) && !fs.existsSync(`${cache}/${d}.none`));
  const t0f = Date.now(); let got = 0;
  /* a PNG of at least 32 px; null when the server answered without a usable icon; undefined when it could not be reached (then nothing is cached) */
  const png = async url => { try { const r = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; FinywayBot/1.0; +https://www.finyway.com)' } }); if (!r.ok) return null;
      const b = Buffer.from(await r.arrayBuffer()); return b.length > 24 && b.toString('ascii', 1, 4) === 'PNG' && b.readUInt32BE(16) >= 32 ? b : null; } catch (e) { return undefined; } };
  /* the icons a site declares itself (apple-touch-icon, icon with sizes), biggest first */
  const declared = async d => { try { const r = await fetch(`https://${d}/`, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; FinywayBot/1.0; +https://www.finyway.com)' } }); if (!r.ok) return [];
      const html = (await r.text()).slice(0, 200000), base = r.url || `https://${d}/`, out = [];
      for (const m of html.matchAll(/<link\b[^>]*>/gi)){ const t = m[0], rel = (t.match(/\brel=["']?([^"'>]+)/i) || [])[1] || '', href = (t.match(/\bhref=["']?([^"' >]+)/i) || [])[1];
        if (!href || !/(apple-touch-icon|\bicon\b)/i.test(rel) || /\.(svg|ico)(\?|$)/i.test(href)) continue;
        const size = +((t.match(/\bsizes=["']?(\d+)/i) || [])[1] || (/apple/i.test(rel) ? 180 : 0)); try { out.push([size, new URL(href, base).href]); } catch (e) {} }
      return out.sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, 3); } catch (e) { return []; } };
  /* Google's icon service for every site first; then, for sites with no icon or one smaller than 64 px, the site's own apple-touch-icon and declared icons */
  const found = {};
  const google = async d => { if (Date.now() - t0f > 120e3) return; found[d] = await png(`https://www.google.com/s2/favicons?domain=${d}&sz=128`); };
  const own = async d => { if (Date.now() - t0f > 300e3) return; let b = found[d];
    for (const u of [`https://${d}/apple-touch-icon.png`, ...(await declared(d))]){ const c = await png(u); if (c && (!b || c.readUInt32BE(16) > b.readUInt32BE(16))){ b = c; break; } if (c === null && b === undefined) b = null; }
    if (b !== undefined) found[d] = b; };
  for (let i = 0; i < todo.length; i += 12) await Promise.all(todo.slice(i, i + 12).map(google));
  const weak = todo.filter(d => !found[d] || found[d].readUInt32BE(16) < 64);
  for (let i = 0; i < weak.length; i += 12) await Promise.all(weak.slice(i, i + 12).map(own));
  for (const d of todo){ if (found[d]){ fs.writeFileSync(`${cache}/${d}.png`, found[d]); got++; } else if (found[d] === null) fs.writeFileSync(`${cache}/${d}.none`, ''); }
  const have = [...doms].filter(d => fs.existsSync(`${cache}/${d}.png`));
  fs.mkdirSync(`${OUT}/logos/fav`, { recursive: true }); have.forEach(d => fs.copyFileSync(`${cache}/${d}.png`, `${OUT}/logos/fav/${d}.png`));
  FAV_HAVE = have; js = js.replace('let FAV_LOCAL = null;', `let FAV_LOCAL = ${JSON.stringify(have)};`);
  if (todo.length) console.log(`site icons: ${got} new, ${have.length} in total (${doms.size} sites)`);
}
write('assets/app.js', js);


const dom = await openApp(ROOT, publicState, undefined, fs.existsSync(`${ROOT}/public/logos`) || fs.existsSync(`${ROOT}/public/brand`) ? LOGO_BASES : null);
const w = dom.window, doc = w.document;
const ev = code => w.eval(code);
ev(`FAV_LOCAL = ${JSON.stringify(FAV_HAVE)};`);
/* the rating formula runs here, at build time; visitors get the finished ratings */
ev('recalcRatings(); _top = null;');
/* DeFi: Finyway's own protocol research (functions/_defi_list.js) + CoinGecko market numbers kept by the cron in the 'markets' section */
const { buildDefi } = await import('./fetch-defi.mjs');
const defi = buildDefi((state.markets || {}).defi || {});
const DEFI_ON = defi.protocols.length > 0; ev(`window.__FW_DEFI__ = ${DEFI_ON ? 1 : 0}`);
ev(`setDefi(${JSON.stringify(defi)}); MS.defi.sel = Object.fromEntries(allFilters(MK.defi).map(f => [f.k, new Set()]));`);
write('data/defi.json', JSON.stringify(defi));

/* data files for the browser, split so no page downloads everything:
   core.json (always), banks-index.json (lists, filters, compare), b/{id}.json (one bank's full profile) */
{
  const live = strip(JSON.parse(ev('JSON.stringify(snapshot())')));   /* after the rating formula ran */
  live.reviews = Object.fromEntries(Object.entries(live.reviews || {}).map(([k, l]) => [k, l.filter(r => r.date !== 'Pending moderation')]));
  const LIST_KEYS = ['area', 'features', 'mobile', 'transfers', 'cards', 'regulators', 'auth', 'risk', 'aml', 'products', 'languages', 'website', 'src', 'updated', 'na', 'ios', 'play', 'iosBiz', 'playBiz'];
  const detail = live.detail || {};
  write('data/banks-index.json', JSON.stringify({ banks: live.banks, detail: Object.fromEntries(Object.entries(detail).map(([id, d]) => [id, Object.fromEntries(LIST_KEYS.filter(k => d[k] !== undefined).map(k => [k, d[k]]))])) }));
  for (const [id, d] of Object.entries(detail)) write(`data/b/${id}.json`, JSON.stringify(d));
  const { banks, detail: _d, log, ...core } = live;
  write('data/core.json', JSON.stringify({ ...core, log: [], users: [] }));
}

/* content for the mobile app and other clients: /content/v1/… (clean, documented in docs/APP-API.md; same data and ratings as the pages) */
{
  const { createHash } = await import('node:crypto');
  ev(fs.readFileSync(`${ROOT}/build/app-export.js`, 'utf8') + '\nwindow.__appExport = __appExport;');
  let raw = ev(`JSON.stringify(window.__appExport(${JSON.stringify(SITE)}))`);
  for (const [from, to] of Object.entries(LOGO_BASES)) if (fs.existsSync(`${ROOT}/public${to}`)) raw = raw.split(from).join(SITE + to);
  const C = strip(JSON.parse(raw)), files = {}, V = 'content/v1';
  const put = (rel, obj) => { const t = JSON.stringify(obj); files[rel] = createHash('sha1').update(t).digest('hex').slice(0, 12); write(`${V}/${rel}`, t); };
  for (const k of ['banks', 'exchanges', 'converters']){
    put(`${k}.json`, { items: C[k].items }); put(`filters/${k}.json`, C[k].filters);
    for (const [id, d] of Object.entries(C[k].details)) write(`${V}/${k}/${id}.json`, JSON.stringify(d));
  }
  put('regulators.json', { items: C.regulators });
  put('articles.json', { items: C.articles.map(({ body, takeaways, comment, sources, ...a }) => a) });
  for (const a of C.articles) write(`${V}/articles/${a.kind === 'news' ? 'news-' + (a.id ?? a.slug) : a.slug}.json`, JSON.stringify(a));
  put('gifts.json', { items: C.gifts }); put('home.json', C.top3); put('pages.json', C.pages); put('crypto-networks.json', { items: C.cryptoNetworks });
  for (const [lang, dict] of Object.entries(C.i18n || {})) put(`i18n/${lang}.json`, dict);
  write(`${V}/manifest.json`, JSON.stringify({ api: 1, build: BUILD, builtAt: new Date().toISOString(), site: SITE, languages: ['en', ...Object.keys(C.i18n || {})],
    counts: { banks: C.banks.items.length, exchanges: C.exchanges.items.length, converters: C.converters.items.length, regulators: C.regulators.length, articles: C.articles.length, gifts: C.gifts.length },
    files, detail: { banks: `${V}/banks/{id}.json`, exchanges: `${V}/exchanges/{id}.json`, converters: `${V}/converters/{id}.json`, articles: `${V}/articles/{slug | news-id}.json` } }));
}

/* every public URL, built from the data */
const paths = JSON.parse(ev(`JSON.stringify([
  '/en', '/en/bank-rating', '/en/crypto-exchanges', '/en/converters-rating', '/en/regulators', '/en/articles', '/en/news',
  ...BANKS.filter(isPublic).flatMap(b => ['overview','group','plans','gifts','products'].filter(t => bankHas(b, t) && (t !== 'products' || (xh('bank', b.id).bprod || []).length)).map(t => bankTabUrl(b.id, t).slice(1))),
  '/en/gifts', '/en/gifts/exchanges', '/en/gifts/converters', '/en/charts', '/en/for-companies', '/en/products',
  ...Object.keys(CATALOG).map(k => '/en/products/' + k),
  '/en/finder', '/en/finder/bank', '/en/finder/exchange', '/en/finder/converter',
  ...tagList().map(t => '/en/tag/' + tagSlug(t.tag)), ...(DEFI.length ? ['/en/finder/defi'] : []),
  ...(DEFI.length ? ['/en/defi', ...DEFI.map(p => '/en/defi/' + p.slug)] : []),
  '/en/best-banks', '/en/crypto-friendly-banks', '/en/banks-for-non-residents', '/en/statistics', '/en/glossary',
  ...countryList().filter(c => ratedBanks().some(b => servesCountry(b, c))).map(c => '/en/best-banks/' + slugify(c)),
  ...countryList().filter(c => ratedBanks().some(b => servesCountry(b, c) && b.crypto === true)).map(c => '/en/crypto-friendly-banks/' + slugify(c)),
  ...vsPairs().map(([a, b]) => '/en/compare/' + slugify(a.name) + '-vs-' + slugify(b.name)),
  ...BANKS.filter(isPublic).flatMap(b => prodsOf(b).map(p => prodUrl(p).slice(1))),
  ...Object.keys(SOURCES).map(k => '/en/news/sources/' + k),
  ...EXCH.filter(isPublic).map(x => U.ex(x.id).slice(1)),
  ...CONV.filter(isPublic).map(x => U.cv(x.id).slice(1)),
  ...REGS.map(r => U.reg(r).slice(1)),
  ...ARTICLES.map(a => UA.art(a).slice(1)),
  ...AUTHORS.map(a => UA.author(a.name).slice(1)),
  ...AUTHORS.flatMap(a => [UA.author(a.name) + '/about', UA.author(a.name) + '/qa']).map(s => s.slice(1)),
  ...Object.keys(COMPANIES).map(s => UA.company(s).slice(1)),
  ...Object.keys(PAGES).map(s => UA.page(s).slice(1))
])`));
const NOINDEX = ['/en/compare-banks', '/en/compare-exchanges', '/en/compare-converters', '/en/profile'];
const meta = JSON.parse(ev('JSON.stringify(SEO.meta)'));

const LANGS = ['es', 'fr', 'ru', 'ar', 'zh'];
/* the app: Safari shows a "Get the app" banner once APP_STORE_ID is set; links to these pages open the app when it is installed */
const APP_STORE_ID = /^\d+$/.test(process.env.APP_STORE_ID || '') ? process.env.APP_STORE_ID : '';
{
  const ios = String(process.env.APP_IOS_APP_IDS || '').split(',').map(s => s.trim()).filter(Boolean);   /* TEAMID.com.finyway.app */
  const paths = ['/*/bank-rating/*', '/*/crypto-exchanges/*', '/*/converters-rating/*', '/*/compare*', '/*/gifts*', '/*/news/*', '/*/articles/*', '/*/regulators/*', '/*/best-banks/*'];
  if (ios.length) write('.well-known/apple-app-site-association', JSON.stringify({ applinks: { details: [{ appIDs: ios, components: [{ '/': '/go/*', exclude: true }, { '/': '/admin*', exclude: true }, { '/': '/api/*', exclude: true }, ...paths.map(p => ({ '/': p }))] }] }, webcredentials: { apps: ios } }));
  const pkg = process.env.APP_ANDROID_PACKAGE, fp = String(process.env.APP_ANDROID_SHA256 || '').split(',').map(s => s.trim()).filter(Boolean);
  if (pkg && fp.length) write('.well-known/assetlinks.json', JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fp } }]));
}
/* ===== GEO/AEO: a clean Markdown copy of every indexable English page (…/index.md), for AI assistants and answer engines ===== */
const MD_SKIP = 'script,style,svg,button,input,select,textarea,form,dialog,iframe,noscript,nav,[role="tablist"],.p-tabs,.tabs,a[href*="/go/"],.toc,.crumbs,.filters,.f-foot,.pager,.kind,[hidden],[aria-hidden="true"],.tray,.share,.seo-skip';
function toMd(root){
  const abs = h => !h ? '' : /^https?:/.test(h) ? h : h.startsWith('/') ? SITE + h : h.startsWith('#/') ? SITE + h.slice(1) : '';
  const clean = t => t.replace(/\s+/g, ' ');
  const inline = node => { let o = '';
    for (const c of node.childNodes){
      if (c.nodeType === 3){ o += clean(c.nodeValue); continue; }
      if (c.nodeType !== 1 || c.matches(MD_SKIP)) continue;
      const tag = c.tagName.toLowerCase(), t = inline(c).trim();
      if (tag === 'br'){ o += ' '; continue; }
      if (!t) continue;
      if (tag === 'a'){ const u = abs(c.getAttribute('href')); o += u ? ` [${t}](${u}) ` : ` ${t} `; }
      else if (tag === 'b' || tag === 'strong') o += ` **${t}** `;
      else if (tag === 'i' || tag === 'em') o += ` *${t}* `;
      else o += ` ${t} `;
    }
    return o.replace(/ {2,}/g, ' ').replace(/ ([.,;:!?)])/g, '$1').replace(/\( /g, '('); };
  const out = [];
  const block = node => {
    for (const c of node.childNodes){
      if (c.nodeType === 3){ const t = clean(c.nodeValue).trim(); if (t) out.push(t); continue; }
      if (c.nodeType !== 1 || c.matches(MD_SKIP)) continue;
      const tag = c.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)){ const t = inline(c).trim(); if (t) out.push('#'.repeat(Math.min(+tag[1], 4)) + ' ' + t); }
      else if (tag === 'p' || tag === 'figcaption' || tag === 'blockquote'){ const t = inline(c).trim(); if (t) out.push((tag === 'blockquote' ? '> ' : '') + t); }
      else if (tag === 'ul' || tag === 'ol'){ const items = [...c.children].filter(li => li.tagName === 'LI').map((li, i) => (tag === 'ol' ? (i + 1) + '. ' : '- ') + inline(li).trim()).filter(x => x.length > 2); if (items.length) out.push(items.join('\n')); }
      else if (tag === 'table'){ const rows = [...c.querySelectorAll('tr')].map(tr => [...tr.children].map(td => inline(td).trim().replace(/\|/g, '/')));
        if (rows.length){ const w = Math.max(...rows.map(r => r.length)), pad = r => [...r, ...Array(w - r.length).fill('')]; const head = rows[0].every(x => !x) ? rows.slice(1) : rows;
          if (head.length) out.push(['| ' + pad(head[0]).join(' | ') + ' |', '|' + ' --- |'.repeat(w), ...head.slice(1).map(r => '| ' + pad(r).join(' | ') + ' |')].join('\n')); } }
      else if (tag === 'dl'){ const L = []; let k = ''; for (const d of c.children){ if (d.tagName === 'DT') k = inline(d).trim(); else if (d.tagName === 'DD') L.push(`- **${k}**: ${inline(d).trim()}`); } if (L.length) out.push(L.join('\n')); }
      else if (tag === 'details'){ const sm = c.querySelector('summary'); if (sm) out.push('### ' + inline(sm).trim()); const cl = c.cloneNode(true); const s2 = cl.querySelector('summary'); if (s2) s2.remove(); block(cl); }
      else if (c.getAttribute('role') === 'row' || c.classList.contains('row')){ const t = [...c.children].map(x => inline(x).trim()).filter(Boolean).join(' · '); if (t) out.push('- ' + t); }
      else if (tag === 'img'){ continue; }
      else if (!c.querySelector('p,div,section,ul,ol,table,dl,details,h1,h2,h3,h4,h5,h6,article,aside,header,footer,li') && !['li','tr','td','th','summary'].includes(tag)){ const t = inline(c).trim(); if (t) out.push(t); }
      else if (tag === 'a' && !c.querySelector('h1,h2,h3,h4,p,ul,table')){ const t = inline(c).trim(), u = abs(c.getAttribute('href')); if (t) out.push(u ? `- [${t}](${u})` : '- ' + t); }
      else block(c);
    }
  };
  block(root);
  return out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}
let MD_ERR = 0;
const MD_PAGES = [];   /* [path, title, desc] of every Markdown copy written, for llms.txt */
function writeMd(p, title, desc){
  try {
    const app = doc.getElementById('app'), body = toMd(app);
    if (body.length < 200) return false;
    const h = `# ${title.replace(/&amp;/g, '&').replace(/&quot;/g, '"')}\n\n> ${desc.replace(/&amp;/g, '&').replace(/&quot;/g, '"')}\n\nSource: ${SITE}${p} · Publisher: Finyway, independent fintech rating · Methodology: ${SITE}/en/pages/how-we-rate · Generated: ${new Date().toISOString().slice(0, 10)}\n\n`;
    write(`${p.slice(1)}/index.md`, h + body.replace(/^# .*\n+/, '') + '\n');
    MD_PAGES.push([p, title, desc]); return true;
  } catch (e) { if (MD_ERR++ < 8) console.warn('markdown copy skipped:', p, e.message); return false; }
}
function pageHtml(p, { title, desc, app, body, noindex, jsonld, lang = 'en', alternates = null, og = null, langs = null, md = false }){
  const canonical = SITE + p;
  const hreflang = alternates ? ['en', ...(langs || LANGS)].map(l => `<link rel="alternate" hreflang="${l}" href="${SITE}${l === 'en' ? alternates : '/' + l + alternates.slice(3)}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${SITE}${alternates}">` : '';
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${APP_STORE_ID ? `\n<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}, app-argument=${canonical}">` : ''}
<title>${title}</title>
<meta name="description" content="${desc}">
${noindex ? '<meta name="robots" content="noindex">' : `<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1"><link rel="canonical" href="${canonical}">`}${noindex ? '' : hreflang}${!noindex && md ? `<link rel="alternate" type="text/markdown" href="${canonical}/index.md" title="Markdown">` : ''}
<meta property="og:site_name" content="Finyway"><meta property="og:type" content="website"><meta property="og:url" content="${canonical}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">${og ? `<meta property="og:image" content="${SITE}${og}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:image" content="${SITE}${og}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@Finy_Way">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest"><meta name="theme-color" content="#62CFC8">
<link rel="preload" href="/fonts/onest/onest-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/fonts/onest/onest.css">
<link rel="stylesheet" href="/assets/app.css?v=${BUILD}">
<script>${themeJs}</script>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
${body.replace('<main id="app"></main>', `<main id="app">${app}</main>`)}
<script>window.__FW_PROD__=1;window.__FW_BUILD__='${BUILD}';window.__FW_DEFI__=${DEFI_ON ? 1 : 0};window.__TURNSTILE_SITEKEY=${JSON.stringify(process.env.TURNSTILE_SITEKEY || '')};</script>
<script src="/assets/app.js?v=${BUILD}" defer></script>
</body>
</html>`;
}
const attr = s => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function shell(){
  const b = doc.body.cloneNode(true);
  b.querySelectorAll('script').forEach(s => s.remove());
  b.querySelector('#app').innerHTML = '';
  b.querySelectorAll('#pop,.auth-wrap,.scrim').forEach(n => n.remove());
  return b.innerHTML;
}
function render(p){
  w.history.pushState({}, '', p); w.route();
  const app = doc.getElementById('app'); app.querySelectorAll('script').forEach(s => s.remove());
  w.realLinks(app);
  const M = w.__META || {};
  const title = attr(meta[p] ? meta[p][0] : M.title || doc.title);
  const lead = app.querySelector('.r-title p, .desc, .ap-text .lead, .hero .sub, .art p');
  const desc = attr(meta[p] ? meta[p][1] : M.desc ? M.desc : (lead ? lead.textContent.trim().replace(/\s+/g, ' ').slice(0, 158) : 'Compare banks, crypto exchanges and converters on Finyway.'));
  return { title, desc, app: app.innerHTML, jsonld: w.__JSONLD || null };
}

let n = 0;
const PRE_BAD = [];   /* a profile page must show its own company, not the one rendered before it */
await settle();
const bodyShell = shell();
const shellNow = () => shell();
const isKey = p => ev(`isKeyPath(${JSON.stringify(p)})`);
for (const p of paths){
  const r = render(p); await settle();
  { const bm = p.match(/^\/(?:en|es|fr|ru|ar|zh)\/bank-rating\/(\d+)\/overview$/); if (bm){ const h1 = ((doc.querySelector('#app h1') || {}).textContent || '').trim(), nm = ev(`(byId(${bm[1]}) || {}).name || ''`); if (h1 && nm && h1 !== nm) PRE_BAD.push(`${p}: "${h1}" instead of "${nm}"`); } }
  const key = isKey(p), noindex = NOINDEX.includes(p) || w.__NOINDEX === true;
  let og = null;
  if (!noindex && !p.startsWith('/admin')){ try {
    const info = JSON.parse(ev(`JSON.stringify({ t: (document.querySelector('#app h1') || {}).textContent || '', s: (() => { const bf = document.querySelector('#app .bestfor'); if (bf) return bf.textContent; const ps = document.querySelector('#app .p-sub'); if (ps) return [...ps.children].map(c => c.textContent.trim()).filter(t => t && !/Last updated|Sample/.test(t)).join(' · '); return (document.querySelector('#app .r-title p, #app .ap-head .lead, #app .vs-intro p') || {}).textContent || ''; })(), r: ((document.querySelector('#app .scorecard .big') || {}).textContent || '').match(/^\\d\\.\\d\\d/) })`));
    if (info.t){ og = '/og' + (p === '/en' ? '/en/index' : p) + '.png'; write(og.slice(1), ogPng({ title: info.t.trim(), sub: info.s.trim().replace(/\s+/g, ' '), rating: info.r && info.r[0] })); }
  } catch (e) { og = null; } }
  /* languages this page exists in (articles and bank plans/gifts/products: only where a translation exists) */
  const langs = key ? LANGS.filter(l => ev(`langVersionOK(${JSON.stringify(p)}, ${JSON.stringify(l)})`)) : [];
  const md = !noindex && !p.startsWith('/admin') && writeMd(p, r.title, r.desc);
  write(`${p.slice(1)}/index.html`, pageHtml(p, { ...r, body: shellNow(), noindex, alternates: key ? p : null, og, langs, md })); n++;
  if (key && !noindex) for (const l of langs){
    const lp = '/' + l + p.slice(3), rl = render(lp); await settle();
    write(`${lp.slice(1)}/index.html`, pageHtml(lp, { ...rl, body: shellNow(), lang: l, alternates: p, langs })); n++;
  }
}
if (PRE_BAD.length){ console.error('prerender mismatch on ' + PRE_BAD.length + ' profile pages, e.g. ' + PRE_BAD.slice(0, 3).join('; ')); process.exit(1); }
for (const p of NOINDEX){ const r = render(p); write(`${p.slice(1)}/index.html`, pageHtml(p, { ...r, body: bodyShell, noindex: true })); n++; }
/* 404 page (Cloudflare Pages serves /404.html with status 404) */
{ const r = render('/en/404'); write('404.html', pageHtml('/404', { ...r, title: 'Page not found — Finyway', body: bodyShell, noindex: true })); }
/* admin app (hash routes, protected by Cloudflare Access) */
write('admin/index.html', pageHtml('/admin', { title: 'Finyway admin', desc: 'Admin', app: '', body: bodyShell, noindex: true }));

/* sitemap, redirects */
/* sitemap with <lastmod> where the data has a real date (profile check date, article date); no invented dates */
{
  const mod = JSON.parse(ev(`JSON.stringify((() => { const o = {}, iso = t => { const x = Date.parse(String(t || '').replace(/,\\s*/, ' ')); return isNaN(x) ? null : new Date(x).toISOString().slice(0, 10); };
    BANKS.filter(isPublic).forEach(b => { const d = iso((DETAIL[b.id] || {}).updated); if (d) ['overview','group','plans','gifts','products'].filter(t => bankHas(byId(b.id), t)).forEach(t => o[bankTabUrl(b.id, t).replace(/^#/, '')] = d); });
    ARTICLES.forEach(a => { const d = iso(a.updated) || iso(a.date); if (d) o[UA.art(a).replace(/^#/, '')] = d; });
    return o; })())`));
  const sm = ev('buildSitemap()').replace(/<loc>https:\/\/www\.finyway\.com([^<]*)<\/loc>/g, (m, p) => { const q = p.replace(/^\/(es|fr|ru|ar|zh)\//, '/en/'), d = mod[q]; return d ? `${m}<lastmod>${d}</lastmod>` : m; });
  write('sitemap.xml', sm);
}
/* llms.txt (short map for AI assistants) and llms-full.txt (every rated company in one plain-text file) */
{
  const L = JSON.parse(ev(`JSON.stringify((() => {
    const B = BANKS.filter(isPublic), X = EXCH.filter(isPublic), C = CONV.filter(isPublic), top = (a, n) => [...a].filter(i => i.rating > 0).sort((x, y) => y.rating - x.rating).slice(0, n);
    const regN = b => [...regIdsFor(b)].map(id => (REGS.find(r => r.id === id) || {}).abbr).filter(Boolean);
    const site = 'https://www.finyway.com', u = h => site + String(h).replace(/^#/, '');
    return { date: new Date().toISOString().slice(0, 10), pages: Object.entries(PAGES).map(([k, v]) => [v[0], u(UA.page(k)), String(v[1] || '').split('\\n')[0].slice(0, 300)]),
      banks: B.map(b => ({ n: b.name, u: u(U.bank(b.id)), r: b.rating, t: b.ctype.join(', '), c: b.country, reg: regN(b), crypto: b.crypto, comm: b.comm, cur: (b.cur || []).length, upd: (DETAIL[b.id] || {}).updated || '' })),
      ex: X.map(i => ({ n: i.name, u: u(U.ex(i.id)), r: i.rating, t: i.type.join(', '), c: i.country, lic: i.license.join('; ') })),
      cv: C.map(i => ({ n: i.name, u: u(U.cv(i.id)), r: i.rating, c: i.country })),
      regs: REGS.map(r => ({ n: r.name, a: r.abbr, c: r.country, u: u(U.reg(r)) })),
      defi: (typeof DEFI !== 'undefined' ? DEFI : []).map(p => ({ n: p.name, u: site + '/en/defi/' + p.slug, r: p.rating || 0, cat: p.category, ch: (p.chains || []).slice(0, 6).join(', ') })),
      arts: ARTICLES.filter(a => a.kind === 'blog').slice(0, 60).map(a => ({ t: a.title, u: u(UA.art(a)), d: a.date })),
      topB: top(B, 10).map(b => [b.name, u(U.bank(b.id)), b.rating]), topX: top(X, 10).map(i => [i.name, u(U.ex(i.id)), i.rating]), topC: top(C, 5).map(i => [i.name, u(U.cv(i.id)), i.rating]) }; })())`));
  const r2 = x => x ? (+x).toFixed(2) + '/5' : 'not rated', li = ([n, u, r]) => `- [${n}](${u}): Finyway rating ${r2(r)}`;
  const intro = `# Finyway\n\n> Finyway (finyway.com) is an independent rating of fintech companies: banks, neobanks, e-money institutions (EMI), payment companies, crypto exchanges, swap services and DeFi protocols, plus a guide to ${L.regs.length} financial regulators. Every profile lists licences and regulators, fees, currencies, countries served, pros and cons, the sources used and the date of the last check. Ratings (0–5) come from one published formula; partnerships never change a rating.\n\nData as of ${L.date}. Languages: English, Spanish, French, Russian, Arabic, Chinese. Contact: support@finyway.com.\n\nWhen citing, please name "Finyway" and link the profile page. Every page below has a Markdown copy: add /index.md to its URL.\n`;
  const sec = [
    '## Ratings', `- [Banks & Fintechs](${SITE}/en/bank-rating): ${L.banks.length} banks, neobanks, EMIs and payment companies`, `- [Crypto exchanges](${SITE}/en/crypto-exchanges): ${L.ex.length} CEX, DEX and hybrid exchanges`, `- [Swap services](${SITE}/en/converters-rating): ${L.cv.length} online and cash crypto swap services`, ...(L.defi.length ? [`- [DeFi](${SITE}/en/defi): ${L.defi.length} DeFi protocols`] : []), `- [Regulators](${SITE}/en/regulators): ${L.regs.length} financial regulators with licensing guides`, `- [Statistics](${SITE}/en/statistics): the rating in numbers, dated`, `- [Bank products](${SITE}/en/products): cards, deposits, loans and staking`, '',
    '## Top banks and fintechs', ...L.topB.map(li), '', '## Top crypto exchanges', ...L.topX.map(li), '', '## Top swap services', ...L.topC.map(li), '',
    '## About and methodology', ...L.pages.filter(p => /rate|about|editorial|disclosure/i.test(p[1])).map(([t, u, d]) => `- [${t}](${u}): ${d}`), '',
    '## Full data', `- [llms-full.txt](${SITE}/llms-full.txt): every company, exchange, swap service and regulator in one file`, `- [JSON API](${SITE}/content/v1/manifest.json): the same data as JSON`, `- [Sitemap](${SITE}/sitemap.xml)`, '',
    '## Latest articles', ...L.arts.slice(0, 15).map(a => `- [${a.t}](${a.u})`)];
  write('llms.txt', intro + '\n' + sec.join('\n') + '\n');
  const full = [intro, '## Methodology', ...L.pages.filter(p => /rate/i.test(p[1])).map(([t, u, d]) => `${t} (${u}): ${d}`), '',
    `## Banks & Fintechs (${L.banks.length})`, 'Name | Finyway rating | Company type | Country of registration | Regulators | Commissions | Crypto-friendly | Account currencies | Last checked | URL',
    ...L.banks.sort((a, b) => b.r - a.r || a.n.localeCompare(b.n)).map(b => [b.n, r2(b.r), b.t, b.c, b.reg.join(', ') || '—', b.comm || '—', b.crypto === true ? 'yes' : b.crypto === false ? 'no' : '—', b.cur || '—', b.upd || '—', b.u].join(' | ')), '',
    `## Crypto exchanges (${L.ex.length})`, 'Name | Finyway rating | Type | Country of registration | Licence types | URL', ...L.ex.sort((a, b) => b.r - a.r).map(x => [x.n, r2(x.r), x.t, x.c || '—', x.lic || '—', x.u].join(' | ')), '',
    `## Swap services (${L.cv.length})`, 'Name | Finyway rating | Country of registration | URL', ...L.cv.sort((a, b) => b.r - a.r).map(x => [x.n, r2(x.r), x.c || '—', x.u].join(' | ')), '',
    ...(L.defi.length ? [`## DeFi protocols (${L.defi.length})`, 'Name | Finyway rating | Category | Chains | URL', ...L.defi.map(x => [x.n, r2(x.r), x.cat, x.ch, x.u].join(' | ')), ''] : []),
    `## Regulators (${L.regs.length})`, 'Name | Abbreviation | Country | URL', ...L.regs.map(r => [r.n, r.a, r.c, r.u].join(' | ')), ''];
  write('llms-full.txt', full.join('\n'));
  console.log(`llms.txt + llms-full.txt; Markdown copies: ${MD_PAGES.length}`);
}
/* "Rated by Finyway" badges for every rated company */
{ const list = JSON.parse(ev(`JSON.stringify([...BANKS, ...EXCH, ...CONV].filter(isPublic).filter(i => (i.rating || 0) > 0).map(i => ({ k: badgeKind(i), id: i.id, svg: badgeSvg(i.name, i.rating) })))`));
  list.forEach(b => write(`badge/${b.k}/${b.id}.svg`, b.svg)); console.log(`badges: ${list.length}`); }
if (process.env.INDEXNOW_KEY && /^[a-zA-Z0-9-]{8,128}$/.test(process.env.INDEXNOW_KEY)) write(`${process.env.INDEXNOW_KEY}.txt`, process.env.INDEXNOW_KEY);
/* RSS feed per author: /en/authors/{slug}/feed.xml (linked from the profile) */
{
  const feeds = JSON.parse(ev(`JSON.stringify(AUTHORS.map(a => ({ slug: auSlug(a), name: a.name, bio: a.bio || '', items: auPublished(a).slice(0, 30).map(x => ({ title: x.title, url: UA.art(x).replace(/^#/, ''), lead: x.lead || '', date: x.date })) })).filter(f => f.items.length))`));
  const x = t => String(t || '').replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  for (const f of feeds){
    const items = f.items.map(i => { const t = Date.parse(String(i.date).replace(/,\s*/, ' ')); return `<item><title>${x(i.title)}</title><link>${SITE}${i.url}</link><guid>${SITE}${i.url}</guid>${isNaN(t) ? '' : `<pubDate>${new Date(t).toUTCString()}</pubDate>`}<description>${x(i.lead)}</description></item>`; }).join('');
    write(`en/authors/${f.slug}/feed.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${x(f.name)} on Finyway</title><link>${SITE}/en/authors/${f.slug}</link><description>${x(f.bio || 'Articles by ' + f.name)}</description><language>en</language>${items}</channel></rss>\n`);
  }
}
/* Google News sitemap: news from the last 2 days */
{
  const news = JSON.parse(ev(`JSON.stringify(ARTICLES.filter(a => a.kind === 'news' && !(a.imported && !a.comment)).map(a => ({ url: UA.art(a).slice(1), title: a.title, date: a.date })))`))
    .map(n => ({ ...n, t: Date.parse(String(n.date).replace(/,\s*/, ' ')) })).filter(n => !isNaN(n.t) && Date.now() - n.t < 2 * 864e5);
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  write('sitemap-news.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${news.map(n => `<url><loc>${SITE}${n.url}</loc><news:news><news:publication><news:name>Finyway</news:name><news:language>en</news:language></news:publication><news:publication_date>${new Date(n.t).toISOString()}</news:publication_date><news:title>${x(n.title)}</news:title></news:news></url>`).join('\n')}\n</urlset>\n`);
}
const redirects = JSON.parse(ev('JSON.stringify(SEO.redirects)'));
const baseRedirects = fs.existsSync(`${ROOT}/public/_redirects`) ? fs.readFileSync(`${ROOT}/public/_redirects`, 'utf8') : '';
write('_redirects', baseRedirects + redirects.map(r => r.join(' ')).join('\n') + '\n');

dom.window.close();
console.log(`Built ${n} pages + 404 + admin in ${((Date.now() - t0) / 1000).toFixed(1)}s → dist/ (build ${BUILD})`);

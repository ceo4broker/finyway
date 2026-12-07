// Admin image upload: types, size, SVG safety, storage in D1 without R2 (and in R2 when bound), serving with safe headers.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare: q => { const st = sql.prepare(q); let args = []; const o = { bind: (...a) => { args = a.map(x => x instanceof Uint8Array ? Buffer.from(x) : x); return o; },
  run: async () => { const r = st.run(...args); return { meta: { changes: r.changes } }; }, first: async () => st.get(...args) || null, all: async () => ({ results: st.all(...args) }) }; return o; } };
const env = { DB, ADMIN_EMAILS: 'boss@x.com', ADMIN_HOST: 'x' };
const UP = await import('../functions/api/admin/upload.js'), MEDIA = await import('../functions/media/[[path]].js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
const up = (body, type, who = 'boss@x.com', name = 'My Logo.PNG') => UP.onRequestPost({ request: new Request('https://x/api/admin/upload', { method: 'POST', body, headers: { 'content-type': type, 'x-filename': name, ...(who ? { 'cf-access-authenticated-user-email': who } : {}) } }), env });
ok((await up(png, 'image/png', null)).status === 401, 'upload needs an admin');
let r = await up(png, 'image/png'); let j = await r.json();
ok(r.status === 200 && /^\/media\/\d{4}\/\d{2}\/my-logo-[a-f0-9]{12}\.png$/.test(j.url), 'PNG uploaded, readable address returned');
const get = u => MEDIA.onRequestGet({ params: { path: u.replace('/media/', '').split('/') }, env });
let g = await get(j.url); ok(g.status === 200 && g.headers.get('content-type') === 'image/png' && (await g.arrayBuffer()).byteLength === png.length, 'served from D1 when no R2 bucket is bound');
ok((await up(new TextEncoder().encode('hello'), 'image/png')).status === 415, 'a file that is not really a PNG is refused');
ok((await up(png, 'application/pdf')).status === 415, 'other file types refused');
ok((await up(new Uint8Array(2 * 1024 * 1024 + 1).fill(1), 'image/png')).status === 413, 'files over 2 MB refused');
ok((await up(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml')).status === 415, 'SVG with a script refused');
j = await (await up(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'), 'image/svg+xml', 'boss@x.com', 'logo.svg')).json();
g = await get(j.url); ok(g.headers.get('content-security-policy').includes('sandbox') && g.headers.get('x-content-type-options') === 'nosniff', 'SVG served in a sandbox');
ok((await MEDIA.onRequestGet({ params: { path: ['..', 'etc', 'passwd'] }, env })).status === 404, 'only media addresses are served');
const store = new Map(); env.IMAGES = { put: async (k, v, o) => store.set(k, { v, t: o.httpMetadata.contentType }), get: async k => store.has(k) ? { body: store.get(k).v, httpMetadata: { contentType: store.get(k).t } } : null };
j = await (await up(png, 'image/png', 'boss@x.com', 'r2.png')).json(); ok(store.size === 1 && (await get(j.url)).status === 200, 'stored in R2 when the IMAGES bucket is bound');
if (fail){ console.log(fail + ' FAILED'); process.exit(1); }

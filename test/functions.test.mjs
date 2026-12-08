// Runs the Pages Functions against a local SQLite database that behaves like D1.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async list => { sql.exec('BEGIN'); try { list.forEach(s => s._exec()); sql.exec('COMMIT'); } catch(e){ sql.exec('ROLLBACK'); throw e; } return []; } };
const env = { DB, STATE_TOKEN: 'tok', DEPLOY_HOOK_URL: '', ALLOW_NO_ACCESS: '0', ADMIN_EMAILS: 'editor@finyway.com' };
const req = (url, opts = {}) => new Request('https://www.finyway.com' + url, opts);
const admin = { 'cf-access-authenticated-user-email': 'editor@finyway.com', 'content-type': 'application/json' };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

const S = await import('../functions/api/admin/state.js'), B = await import('../functions/api/build-state.js'), R = await import('../functions/api/reviews.js'), C = await import('../functions/api/comments.js'), N = await import('../functions/api/subscribe.js'), G = await import('../functions/go/[kind]/[id].js'), K = await import('../functions/api/admin/clicks.js');
const state = JSON.parse(fs.readFileSync('data/state.json', 'utf8'));

ok((await S.onRequestGet({ request: req('/api/admin/state'), env })).status === 401, 'admin API refuses requests without Cloudflare Access');
ok((await S.onRequestGet({ request: req('/api/admin/state', { headers: admin }), env })).status === 404, 'empty database → 404 (admin falls back to built-in data)');
const bank = state.banks.find(b => b.id === 1); bank.adj = 0.3; bank.adjReason = 'test'; state.detail['1'].partner = 'https://partner.example.com/rev';
let r = await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: admin, body: JSON.stringify(state) }), env });
ok(r.status === 200, `admin save → 200 (${(await r.json()).changes} statements)`);
r = await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: admin, body: JSON.stringify(state) }), env });
ok((await r.json()).changes <= 15, 'saving again without changes writes only sections/log (diffing works)');
const full = await (await S.onRequestGet({ request: req('/api/admin/state', { headers: admin }), env })).json();
ok(full.banks.length === state.banks.length && full.detail['1'].partner, 'admin GET returns everything incl. partner link');
ok((await B.onRequestGet({ request: req('/api/build-state'), env })).status === 401, 'build-state needs the token');
const pub = await (await B.onRequestGet({ request: req('/api/build-state', { headers: { authorization: 'Bearer tok' } }), env })).json();
ok(!JSON.stringify(pub).includes('partner.example.com') && pub.banks.find(b => b.id === 1).adjReason === undefined, 'build data has no partner links or internal fields');
/* a signed-in site user (sessions are tested in auth.test.mjs) */
const { sha } = await import('../functions/_auth.js');
sql.prepare("INSERT INTO site_users (email, name) VALUES ('ann@x.com', 'Ann')").run();
sql.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, 1, ?)').run(await sha('a'.repeat(64)), Date.now() + 864e5);
const userCookie = { cookie: 'fw_session=' + 'a'.repeat(64) };
ok((await R.onRequestPost({ request: req('/api/reviews', { method: 'POST', headers: userCookie, body: JSON.stringify({ target: 'bank-1', review: 'Good', stars: 4 }) }), env })).status === 200, 'review accepted as pending');
ok((await R.onRequestPost({ request: req('/api/reviews', { method: 'POST', headers: userCookie, body: JSON.stringify({ target: 'x', stars: 9 }) }), env })).status === 400, 'invalid review rejected');
const s2 = await (await S.onRequestGet({ request: req('/api/admin/state', { headers: admin }), env })).json();
ok(s2.reviews['bank-1'][0].date === 'Pending moderation', 'admin sees the pending review');
const pub2 = await (await B.onRequestGet({ request: req('/api/build-state', { headers: { authorization: 'Bearer tok' } }), env })).json();
ok(!pub2.reviews['bank-1'], 'pending review is not public');
s2.reviews['bank-1'][0].date = '2026-12-02';
await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: admin, body: JSON.stringify(s2) }), env });
const pub3 = await (await B.onRequestGet({ request: req('/api/build-state', { headers: { authorization: 'Bearer tok' } }), env })).json();
ok(pub3.reviews['bank-1'] && pub3.reviews['bank-1'].length === 1, 'approved review becomes public');
ok((await C.onRequestPost({ request: req('/api/comments', { method: 'POST', headers: userCookie, body: JSON.stringify({ slug: 'gold-market-alert-below-4000', text: 'Nice' }) }), env })).status === 200, 'comment saved');
env.ALLOW_NO_TURNSTILE = '1';
ok((await N.onRequestPost({ request: req('/api/subscribe', { method: 'POST', body: JSON.stringify({ email: 'A@B.com' }) }), env })).status === 200, 'subscriber saved');
r = await G.onRequestGet({ params: { kind: 'bank', id: '1' }, request: req('/go/bank/1', { headers: { referer: 'https://www.finyway.com/en/bank-rating' } }), env });
ok(r.status === 302 && r.headers.get('location') === 'https://partner.example.com/rev', '/go/bank/1 → partner link (302)');
r = await G.onRequestGet({ params: { kind: 'exchange', id: '46' }, request: req('/go/exchange/46'), env });
ok(r.status === 302 && r.headers.get('location') === 'https://coinex.com', '/go/exchange/46 → website when no partner link');
const clicks = await (await K.onRequestGet({ request: req('/api/admin/clicks', { headers: admin }), env })).json();
ok(clicks.length === 2 && clicks.find(c => c.item_id === '1').partner_clicks === 1, 'clicks are counted, partner clicks separately');
/* account-opening buttons: ?to=open uses the sign-up partner link, else the home-page partner link */
r = await G.onRequestGet({ params: { kind: 'bank', id: '1' }, request: req('/go/bank/1?to=open'), env });
ok(r.status === 302 && r.headers.get('location') === 'https://partner.example.com/rev', '?to=open without a sign-up link → home-page partner link');
{ const row = await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = '1'").first(); const dd = JSON.parse(row.data); dd.partnerOpen = 'https://partner.example.com/rev-open';
  await env.DB.prepare("UPDATE items SET data = ?1 WHERE kind = 'detail' AND id = '1'").bind(JSON.stringify(dd)).run(); }
r = await G.onRequestGet({ params: { kind: 'bank', id: '1' }, request: req('/go/bank/1?to=open'), env });
ok(r.status === 302 && r.headers.get('location') === 'https://partner.example.com/rev-open', '?to=open → sign-up partner link');
r = await G.onRequestGet({ params: { kind: 'bank', id: '1' }, request: req('/go/bank/1'), env });
ok(r.headers.get('location') === 'https://partner.example.com/rev', 'plain /go keeps the home-page partner link');
const pubX = await (await B.onRequestGet({ request: req('/api/build-state', { headers: { authorization: 'Bearer tok' } }), env })).json();
ok(!JSON.stringify(pubX).includes('rev-open'), 'sign-up partner link never reaches public data');
const deleted = { ...s2, banks: s2.banks.filter(b => b.id !== 32), log: [{ what: 'Deleted <b>Neon</b>' }] };
await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: admin, body: JSON.stringify(deleted) }), env });
ok(!sql.prepare("SELECT 1 FROM items WHERE kind='bank' AND id='32'").get(), 'deleting a company in the admin removes it from D1');
ok(sql.prepare('SELECT COUNT(*) n FROM audit_log').get().n >= 1, 'audit log written');
const U2 = await import('../functions/api/admin/users.js'), ME = await import('../functions/api/admin/me.js'), SB = await import('../functions/api/admin/subscribers.js'), PB = await import('../functions/api/admin/publish.js');
await U2.onRequestPut({ request: req('/api/admin/users', { method: 'PUT', headers: admin, body: JSON.stringify([{ email: 'copy@finyway.com', name: 'Copy', role: 'Copywriter' }, { email: 'mod@finyway.com', name: 'Mod', role: 'Moderator' }, { email: 'ed@finyway.com', name: 'Ed', role: 'Editor' }]) }), env });
const as = email => ({ 'cf-access-authenticated-user-email': email, 'content-type': 'application/json' });
ok((await (await ME.onRequestGet({ request: req('/api/admin/me', { headers: as('copy@finyway.com') }), env })).json()).role === 'Copywriter', 'role is read from the users table');
ok((await ME.onRequestGet({ request: req('/api/admin/me', { headers: as('stranger@x.com') }), env })).status === 403, 'unknown email has no admin access even past Access');
const cur = await (await S.onRequestGet({ request: req('/api/admin/state', { headers: as('copy@finyway.com') }), env })).json();
const c1 = JSON.parse(JSON.stringify(cur)); c1.articles = [{ slug: 'test-article', kind: 'blog', title: 'Copywriter edit', author: 'Finyway Editorial' }];
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('copy@finyway.com'), body: JSON.stringify(c1) }), env })).status === 200, 'Copywriter can edit articles');
const c2 = JSON.parse(JSON.stringify(c1)); c2.banks[0].name = 'Hacked';
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('copy@finyway.com'), body: JSON.stringify(c2) }), env })).status === 403, 'Copywriter cannot edit companies');
const c3 = JSON.parse(JSON.stringify(c1)); c3.banks.find(b => b.id === 2).country = 'United Kingdom of GB';
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('ed@finyway.com'), body: JSON.stringify(c3) }), env })).status === 200, 'Editor can edit companies');
const c4 = JSON.parse(JSON.stringify(c3)); c4.detail['2'] = { ...c4.detail['2'], partner: 'https://evil.example' };
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('ed@finyway.com'), body: JSON.stringify(c4) }), env })).status === 403, 'Editor cannot change partner links (internal)');
ok((await PB.onRequestPost({ request: req('/api/admin/publish', { method: 'POST', headers: as('ed@finyway.com') }), env })).status === 403, 'Editor cannot publish');
/* Author role (bloggers): own articles and own profile only */
await U2.onRequestPut({ request: req('/api/admin/users', { method: 'PUT', headers: admin, body: JSON.stringify([{ email: 'copy@finyway.com', name: 'Copy', role: 'Copywriter' }, { email: 'mod@finyway.com', name: 'Mod', role: 'Moderator' }, { email: 'ed@finyway.com', name: 'Ed', role: 'Editor' }, { email: 'leo.taylor@finyway.com', name: 'Leo', role: 'Author', companies: ['Leo Taylor'] }]) }), env });
ok((await (await ME.onRequestGet({ request: req('/api/admin/me', { headers: as('leo.taylor@finyway.com') }), env })).json()).author === 'Leo Taylor', 'Author role knows whose articles are theirs');
const st = async who => await (await S.onRequestGet({ request: req('/api/admin/state', { headers: as(who) }), env })).json();
let a0 = await st('leo.taylor@finyway.com'); a0.articles.push({ slug: 'leo-1', kind: 'blog', title: 'Business accounts in the UAE', author: 'Leo Taylor' });
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('leo.taylor@finyway.com'), body: JSON.stringify(a0) }), env })).status === 200, 'Author can add and edit their own article');
let a1 = await st('leo.taylor@finyway.com'); a1.articles.find(x => x.slug === 'test-article').title = 'Edited by Leo';
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('leo.taylor@finyway.com'), body: JSON.stringify(a1) }), env })).status === 403, 'Author cannot edit someone else’s article');
let a2 = await st('leo.taylor@finyway.com'); a2.articles.find(x => x.slug === 'leo-1').author = 'Finyway Editorial';
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('leo.taylor@finyway.com'), body: JSON.stringify(a2) }), env })).status === 403, 'Author cannot hand an article to another author');
let a3 = await st('leo.taylor@finyway.com'); a3.banks[0].name = 'Hacked';
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('leo.taylor@finyway.com'), body: JSON.stringify(a3) }), env })).status === 403, 'Author cannot edit companies');
ok((await SB.onRequestGet({ request: req('/api/admin/subscribers', { headers: admin }), env })).status === 200, 'Admin sees subscribers');
ok((await SB.onRequestGet({ request: req('/api/admin/subscribers', { headers: as('mod@finyway.com') }), env })).status === 403, 'Moderator cannot see subscribers');
/* company accounts and leads */
const CP = await import('../functions/api/admin/company-proposal.js'), PR = await import('../functions/api/admin/proposals.js'), LD = await import('../functions/api/leads.js'), LA = await import('../functions/api/admin/leads.js');
await U2.onRequestPut({ request: req('/api/admin/users', { method: 'PUT', headers: admin, body: JSON.stringify([{ email: 'pr@revolut.com', name: 'Revolut', role: 'Company', companies: ['bank:2'] }, { email: 'ed@finyway.com', name: 'Ed', role: 'Editor' }]) }), env });
const cur2 = JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='bank' AND id='2'").get().data);
const after = JSON.stringify({ it: { ...cur2, name: 'Revolut UK Ltd', partner: 'https://evil.example', rating: 5 }, d: null });
ok((await CP.onRequestPost({ request: req('/api/admin/company-proposal', { method: 'POST', headers: as('pr@revolut.com'), body: JSON.stringify({ kind: 'bank', id: 34, after }) }), env })).status === 403, 'company cannot propose changes to another company');
ok((await CP.onRequestPost({ request: req('/api/admin/company-proposal', { method: 'POST', headers: as('pr@revolut.com'), body: JSON.stringify({ kind: 'bank', id: 2, after }) }), env })).status === 200, 'company sends changes to its own profile');
ok(JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='bank' AND id='2'").get().data).name === cur2.name, 'nothing changes on the site before review');
const pending = (await (await PR.onRequestGet({ request: req('/api/admin/proposals', { headers: as('ed@finyway.com') }), env })).json()).proposals.find(p => p.field === '★ Company update');
await PR.onRequestPost({ request: req('/api/admin/proposals', { method: 'POST', headers: as('ed@finyway.com'), body: JSON.stringify({ id: pending.id, decision: 'approve' }) }), env });
const now2 = JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='bank' AND id='2'").get().data);
ok(now2.name === 'Revolut UK Ltd' && now2.partner !== 'https://evil.example' && now2.rating !== 5, 'after approval the change is live, but partner link and rating stay untouched');
ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('pr@revolut.com'), body: JSON.stringify({ ...full, changedKeys: ['bank:2'] }) }), env })).status === 403, 'company cannot write directly through the admin save');
ok((await LD.onRequestPost({ request: req('/api/leads', { method: 'POST', body: JSON.stringify({ company: 'Bank Norwegian', name: 'Ola', email: 'ola@bn.no', interest: 'Partnership (affiliate)' }) }), env })).status === 200, 'lead from For Companies saved');
ok((await (await LA.onRequestGet({ request: req('/api/admin/leads', { headers: admin }), env })).json()).length === 1, 'admin sees the lead');

/* the built public script carries no partner links */
{ const fs = await import('node:fs'); if (fs.existsSync('dist/assets/app.js')){ const js = fs.readFileSync('dist/assets/app.js', 'utf8'); ok(!/ref=CPA_|invite\.kraken\.com|refcode=|ref_id=/.test(js), 'no partner link in the public script'); } }

/* scheduled articles (publishAt): hidden from the public site until their time */
{ const LIB = await import('../functions/_lib.js');
  ok(LIB.isLive({ title: 'x' }) && !LIB.isLive({ status: 'draft' }) && !LIB.isLive({ publishAt: new Date(Date.now() + 3600e3).toISOString() }) && LIB.isLive({ publishAt: new Date(Date.now() - 60e3).toISOString() }), 'isLive: drafts and future publishAt are hidden, past publishAt is live');
  const fut = { slug: 'sched-future', kind: 'blog', title: 'Later', author: 'Leo Taylor', publishAt: new Date(Date.now() + 86400e3).toISOString() };
  const past = { slug: 'sched-past', kind: 'blog', title: 'Now', author: 'Leo Taylor', publishAt: new Date(Date.now() - 60e3).toISOString() };
  for (const a of [fut, past]) env.DB.prepare ? await env.DB.prepare("INSERT OR REPLACE INTO items (kind, id, data) VALUES ('article', ?1, ?2)").bind(a.slug, JSON.stringify(a)).run() : null;
  const pub = await LIB.loadState(env, { publicOnly: true }); const slugs = (pub.articles || []).map(a => a.slug);
  ok(!slugs.includes('sched-future') && slugs.includes('sched-past'), 'public state hides a scheduled article until publishAt and shows it after');
  const adm = await LIB.loadState(env); ok((adm.articles || []).some(a => a.slug === 'sched-future'), 'the admin still sees the scheduled article'); }

/* outside authors never receive partner links or internal notes, and can still save their own profile */
{ sql.prepare("INSERT OR REPLACE INTO users (email, name, role, companies) VALUES ('leo.taylor@finyway.com', 'Leo', 'Author', '[\"Leo Taylor\"]')").run();
  const st = async who => await (await S.onRequestGet({ request: req('/api/admin/state', { headers: as(who) }), env })).json();
  const raw = JSON.parse(JSON.stringify(await st('editor@finyway.com'))); raw.authors = [...(raw.authors || []).filter(a => a.name !== 'Leo Taylor'), { name: 'Leo Taylor', slug: 'leo-taylor', bio: 'x', notes: 'Work email: leo.taylor@finyway.com' }];
  raw.detail['2'] = { ...raw.detail['2'], partner: 'https://partner.example/ref' };
  ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: admin, body: JSON.stringify(raw) }), env })).status === 200, 'admin saved an internal note and a partner link');
  const a = await st('leo.taylor@finyway.com'); const txt = JSON.stringify(a);
  ok(!txt.includes('partner.example') && !txt.includes('Work email') && !('affp' in a), 'Author does not receive partner links, internal notes or partner programmes');
  a.authors.find(x => x.name === 'Leo Taylor').bio = 'Finyway team. Business accounts.';
  ok((await S.onRequestPut({ request: req('/api/admin/state', { method: 'PUT', headers: as('leo.taylor@finyway.com'), body: JSON.stringify({ ...a, changedKeys: ['author:Leo Taylor'] }) }), env })).status === 200, 'Author can save their own profile');
  const b = await st('editor@finyway.com'); ok(b.authors.find(x => x.name === 'Leo Taylor').notes === 'Work email: leo.taylor@finyway.com' && b.detail['2'].partner === 'https://partner.example/ref', 'internal note and partner link survive the Author’s save'); }

/* admin requests only on the site's own host: a forged email header on *.pages.dev is refused */
{ const ME2 = await import('../functions/api/admin/me.js');
  ok((await ME2.onRequestGet({ request: new Request('https://finyway.pages.dev/api/admin/me', { headers: admin }), env })).status === 403, 'admin email header on another host (pages.dev) is ignored');
  ok((await ME2.onRequestGet({ request: req('/api/admin/me', { headers: admin }), env: { ...env, ACCESS_TEAM: 'finyway', ACCESS_AUD: 'aud123' } })).status === 403, 'with ACCESS_AUD set, a header without a signed Access token is refused'); }

/* one-time setup from the admin on an empty database */
{ const SETUP = await import('../functions/api/admin/setup.js');
  const sql2 = new DatabaseSync(':memory:');
  const st2 = (q, args = []) => ({ bind: (...a) => st2(q, a), all: async () => ({ results: sql2.prepare(q).all(...args) }), first: async () => sql2.prepare(q).get(...args) ?? null, run: async () => sql2.prepare(q).run(...args), _exec: () => sql2.prepare(q).run(...args) });
  const DB2 = { prepare: q => st2(q), batch: async list => { sql2.exec('BEGIN'); try { list.forEach(s => s._exec()); sql2.exec('COMMIT'); } catch (e) { sql2.exec('ROLLBACK'); throw e; } return []; } };
  const env2 = { DB: DB2, ADMIN_EMAILS: 'editor@finyway.com' };
  let g = await (await SETUP.onRequestGet({ request: req('/api/admin/setup', { headers: admin }), env: env2 })).json();
  ok(g.needed && g.owner && !g.tables, 'setup: an empty database needs the setup');
  ok((await SETUP.onRequestPost({ request: req('/api/admin/setup', { method: 'POST', headers: { 'cf-access-authenticated-user-email': 'someone@finyway.com' } }), env: env2 })).status !== 200, 'setup: only owners from ADMIN_EMAILS can run it');
  let r, calls = 0; do { r = await (await SETUP.onRequestPost({ request: req('/api/admin/setup', { method: 'POST', headers: admin }), env: env2 })).json(); calls++; } while (r.ok && !r.finished && calls < 50);
  ok(r.finished, `setup: finished in ${calls} steps`);
  const n = k => sql2.prepare('SELECT COUNT(*) AS n FROM items WHERE kind = ?').get(k).n;
  const st = JSON.parse(fs.readFileSync('data/state.json', 'utf8'));
  ok(n('bank') === st.banks.length && n('article') === st.articles.length && n('author') === st.authors.length, 'setup: all banks, articles and authors loaded');
  ok(sql2.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'Author'").get().n === 12, 'setup: the 12 authors can sign in');
  ok(JSON.parse(sql2.prepare("SELECT data FROM items WHERE kind = 'bank' AND id = '2'").get().data).name === st.banks.find(b => b.id === 2).name, 'setup: data is stored intact');
  ok((await SETUP.onRequestPost({ request: req('/api/admin/setup', { method: 'POST', headers: admin }), env: env2 })).status === 409, 'setup: cannot run a second time');
  g = await (await SETUP.onRequestGet({ request: req('/api/admin/setup', { headers: admin }), env: env2 })).json(); ok(!g.needed && g.done, 'setup: no longer offered'); }

/* generated files match their sources */
{ const { schemaStatements } = await import('../build/gen-schema.mjs'); const { SCHEMA } = await import('../functions/_schema.js'); const { SEED } = await import('../functions/_seed-data.js'); const { seedStatements } = await import('../functions/_seed.js');
  ok(JSON.stringify(schemaStatements(fs.readFileSync('schema.sql', 'utf8'))) === JSON.stringify(SCHEMA), 'functions/_schema.js matches schema.sql (run node build/gen-schema.mjs after changing it)');
  ok(JSON.stringify(SEED) === JSON.stringify(seedStatements(JSON.parse(fs.readFileSync('data/state.json', 'utf8')), JSON.parse(fs.readFileSync('data/launch/bloggers.json', 'utf8')).users)), 'functions/_seed-data.js matches data/state.json and the launch logins'); }
{ /* blog views: one per visitor per article per day, bots not counted, unknown article refused */
  const V = await import('../functions/api/views.js'), row = sql.prepare("SELECT id, data FROM items WHERE kind = 'article' LIMIT 1").get(), slug = JSON.parse(row.data).slug || row.id;
  const hit = (ua, ip = '1.2.3.4', s = slug) => V.onRequestPost({ request: req('/api/views', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': ua, 'cf-connecting-ip': ip }, body: JSON.stringify({ slug: s }) }), env }).then(r => r.json());
  const a = await hit('Mozilla/5.0 Chrome'), b = await hit('Mozilla/5.0 Chrome'), c = await hit('Mozilla/5.0 Chrome', '5.6.7.8'), d = await hit('Googlebot/2.1'), e = await hit('Mozilla/5.0', '1.1.1.1', 'no-such-article');
  const all = await (await V.onRequestGet({ env })).json();
  ok(a.counted && !b.counted && c.counted && !d.counted && e.error && all[slug] === 2, 'views: two visitors = 2, repeat and bots not counted, unknown article refused');
}

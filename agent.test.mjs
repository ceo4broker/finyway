// Tests the MCP connector (what Claude uses) against a local SQLite that behaves like D1.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async l => { sql.exec('BEGIN'); try { l.forEach(s => s._exec()); sql.exec('COMMIT'); } catch(e){ sql.exec('ROLLBACK'); throw e; } return []; } };
let hooks = 0;
globalThis.fetch = async (url, o = {}) => { if (String(url).startsWith('https://hook')) { hooks++; return new Response('ok'); } if (String(url).includes('dead')) return new Response('', { status: 404 }); return new Response('', { status: 200 }); };
const env = { DB, AGENT_KEY: 'k3y', DEPLOY_HOOK_URL: 'https://hook.example', ADMIN_EMAILS: 'boss@finyway.com', ADMIN_HOST: 'x' };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const { saveState } = await import('../functions/_lib.js');
const state = JSON.parse(fs.readFileSync('data/state.json', 'utf8'));
state.detail['34'].partner = 'https://dead-partner.example/monzo';
await saveState(env, state, { email: 'boss@finyway.com', role: 'Admin' });
const M = await import('../functions/mcp/[key].js'), P = await import('../functions/api/admin/proposals.js');
let n = 0; const mcp = async (method, params, key = 'k3y') => { const r = await M.onRequest({ request: new Request('https://www.finyway.com/mcp/' + key, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) }), env, params: { key } }); return r.status === 200 ? r.json() : { status: r.status }; };
const tool = async (name, args) => { const r = await mcp('tools/call', { name, arguments: args }); return { err: r.result.isError, data: (() => { try { return JSON.parse(r.result.content[0].text); } catch(e){ return r.result.content[0].text; } })() }; };

ok((await mcp('initialize', {}, 'wrong')).status === 404, 'wrong key → 404 (connector URL is the secret)');
const init = await mcp('initialize', { protocolVersion: '2025-06-18' }); ok(init.result.serverInfo.name === 'finyway', 'MCP initialize works');
{ const tl = (await mcp('tools/list', {})).result.tools.map(t => t.name); ok(tl.length >= 19 && ['translate_offers', 'get_offers_translation_queue', 'translate_article', 'get_article_translation_queue'].every(t => tl.includes(t)), 'tools listed, including translation of offers and articles'); }
const q = await tool('get_work_queue', { kind: 'bank', limit: 5 }); ok(Array.isArray(q.data) && q.data.length === 5, 'work queue returns banks to check');
const c = await tool('get_company', { kind: 'bank', id: '34' }); ok(c.data.data.name === 'Monzo UK' && !JSON.stringify(c.data).includes('dead-partner'), 'get_company hides the partner link');
let r = await tool('propose_update', { kind: 'bank', id: '34', changes: [{ field: 'Email', value: 'help@monzo.com', sources: [], evidence: 'x' }] });
ok(r.data.rejected.length === 1, 'change without a source is rejected');
r = await tool('propose_update', { kind: 'bank', id: '34', changes: [{ field: 'Number of branches', value: 0, sources: ['https://monzo.com/about'], evidence: 'Digital-only bank' }, { field: 'Account Currency', value: ['GBP', 'USD', 'EURO'], sources: ['https://monzo.com'], evidence: 'x' }] });
ok(r.data.applied.length === 1 && r.data.rejected[0].error.includes('Not in the dictionary'), 'safe change applied, value outside the dictionary rejected');
r = await tool('propose_update', { kind: 'bank', id: '34', changes: [{ field: 'License type', value: 'E-Money Institutions (EMIs)', sources: ['https://monzo.com/legal'], evidence: 'x' }] });
ok(r.data.rejected.length === 1, 'important change with only the company site is rejected');
r = await tool('propose_update', { kind: 'bank', id: '34', changes: [{ field: 'License type', value: 'E-Money Institutions (EMIs)', sources: ['https://monzo.com/legal', 'https://register.fca.org.uk/s/firm?id=x'], evidence: 'FCA register lists e-money permissions' }] });
ok(r.data.pending.length === 1, 'important change with an independent register goes to approval');
r = await tool('propose_update', { kind: 'bank', id: '34', changes: [{ field: 'Partner', value: 'https://evil', sources: ['https://a.com', 'https://b.com'], evidence: 'x' }] });
ok(r.data.rejected.length === 1, 'partner link cannot be changed through the connector');
const pr = await (await P.onRequestGet({ request: new Request('https://x/api/admin/proposals', { headers: { 'cf-access-authenticated-user-email': 'boss@finyway.com' } }), env })).json();
ok(pr.proposals.length === 1, 'admin sees the proposal');
await P.onRequestPost({ request: new Request('https://x/api/admin/proposals', { method: 'POST', headers: { 'cf-access-authenticated-user-email': 'boss@finyway.com' }, body: JSON.stringify({ id: pr.proposals[0].id, decision: 'approve' }) }), env });
ok(JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='bank' AND id='34'").get().data).license === 'E-Money Institutions (EMIs)', 'approval applies the change');
r = await tool('add_company', { kind: 'bank', name: 'Monzo UK', website: 'https://monzo.com', country: 'United Kingdom', sources: ['https://a.com', 'https://b.com'] });
ok(r.err, 'duplicate company is refused');
r = await tool('add_company', { kind: 'bank', name: 'Example Test Bank', website: 'https://example-test-bank.no', country: 'Norway', sources: ['https://www.finanstilsynet.no/x', 'https://example-test-bank.no'] });
ok(r.data.status === 'DRAFT', 'new company added as draft');
let lk = { data: { broken: [], never_checked_left: 1 } }, broken = [], guard = 0;
while (lk.data.never_checked_left > 0 && guard++ < 20){ lk = await tool('check_links', { limit: 60 }); broken.push(...lk.data.broken); }
lk.data.broken = broken;
ok(lk.data.broken.some(b => b.field === 'partner' && b.url === '(partner link hidden)'), 'broken partner link reported without revealing it');
ok((await tool('publish', {})).data.includes('rebuild started') && hooks === 1, 'publish triggers the rebuild');
ok((await tool('publish', {})).data.includes('Nothing new'), 'second publish without changes does nothing');
/* an admin save made from an older page must not overwrite Claude's change */
const stale = JSON.parse(JSON.stringify(state)); stale.banks.find(b => b.id === 2).country = 'United Kingdom';
await saveState(env, { ...stale, changedKeys: ['bank:2'], deletedKeys: [] }, { email: 'boss@finyway.com', role: 'Admin' });
ok(JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='bank' AND id='34'").get().data).license === 'E-Money Institutions (EMIs)', 'admin save of another bank keeps Claude’s change');

r = await tool('set_affiliate_programme', { kind: 'bank', id: '11', status: 'Public programme', network: 'Partnerize', commission: 'CPA', sources: ['https://wise.com/partners'] });
ok(!r.err && JSON.parse(sql.prepare("SELECT data FROM sections WHERE name='affp'").get().data).bank['11'][1] === 'Partnerize', 'Claude records an affiliate programme with its source');

/* translations */
sql.prepare("UPDATE items SET data = json_set(data, '$.rating', 4.4) WHERE kind = 'bank' AND id = '2'").run();
const dRow = sql.prepare("SELECT data FROM items WHERE kind='detail' AND id='2'").get(); if (!dRow) sql.prepare("INSERT INTO items (kind, id, data) VALUES ('detail', '2', ?)").run(JSON.stringify({ desc: 'Revolut is a global super-app.', pros: [['Low fees', 'Cheap FX']] }));
{ const r2 = sql.prepare("SELECT data FROM items WHERE kind='detail' AND id='2'").get(), d2 = JSON.parse(r2.data); if (d2.i18n) delete d2.i18n.es; sql.prepare("UPDATE items SET data = ? WHERE kind='detail' AND id='2'").run(JSON.stringify(d2)); } /* the seed already carries a Spanish text: start this check untranslated */
let tq = ((await tool('get_translation_queue', { lang: 'es' })).data || []);
ok(Array.isArray(tq) && tq.some(x => x.id === '2'), 'translation queue lists untranslated top profiles');
r = await tool('translate_content', { id: '2', lang: 'es', desc: JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='detail' AND id='2'").get().data).desc });
ok(r.err, 'copying the English text is refused');
r = await tool('translate_content', { id: '2', lang: 'es', desc: 'Revolut es una superapp financiera global.', pros: [['Comisiones bajas', 'Cambio barato']] });
ok(r.err && /same order/.test(r.data), 'pros must match the English list');
r = await tool('translate_content', { id: '2', lang: 'es', desc: 'Revolut es una superapp financiera global.', bestFor: 'Pagos en varias divisas' });
ok(!r.err && JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='detail' AND id='2'").get().data).i18n.es.desc.startsWith('Revolut es'), 'Spanish description saved');
tq = ((await tool('get_translation_queue', { lang: 'es' })).data || []); ok(!tq.some(x => x.id === '2'), 'translated profile leaves the queue');

/* translations of gifts, plans and products */
{ let oq = await tool('get_offers_translation_queue', { lang: 'ru' }); ok(typeof oq.data === 'string' ? /Everything is translated/.test(oq.data) : !oq.data.some(x => x.id === '2'), 'offers: Revolut plans and products already translated into ru');
  const ex = JSON.parse(sql.prepare("SELECT data FROM sections WHERE name = 'extra'").get().data); ex.bank['2'].tariffs[0][2] = 'Free account with a card and savings.';
  sql.prepare("UPDATE sections SET data = ?1 WHERE name = 'extra'").run(JSON.stringify(ex));
  oq = await tool('get_offers_translation_queue', { lang: 'ru' }); oq.data = Array.isArray(oq.data) ? oq.data.filter(x => x.id === '2') : oq.data; ok(Array.isArray(oq.data) && oq.data[0].id === '2' && oq.data[0].tariffs.length === 5 && oq.data[0].tariffs[0][2] === 'Free account with a card and savings.', 'offers: a changed plan goes back to the queue with the English rows');
  r = await tool('translate_offers', { kind: 'bank', id: '2', lang: 'ru', tariffs: [['Standard', 'Бесплатно', 'Счёт', '']] }); ok(r.err && /5 rows/.test(r.data), 'offers: wrong number of rows refused');
  const tr = oq.data[0].tariffs.map(([n, p, d, f]) => [n, p, d === 'Free account with a card and savings.' ? 'Бесплатный счёт с картой и сбережениями.' : d + ' (ru)', f]);
  r = await tool('translate_offers', { kind: 'bank', id: '2', lang: 'ru', tariffs: tr }); ok(!r.err && r.data.blocks === 1, 'offers: translation saved');
  const t = JSON.parse(sql.prepare("SELECT data FROM sections WHERE name = 'extra'").get().data).bank['2'].i18n.ru;
  ok(t.tariffs[0]['2'] === 'Бесплатный счёт с картой и сбережениями.' && !('0' in t.tariffs[0]) && t.bprod && t.bprod.length === 3, 'offers: only translated cells stored (plan names unchanged), products translation kept');
  oq = await tool('get_offers_translation_queue', { lang: 'ru' }); ok(typeof oq.data === 'string' || !oq.data.some(x => x.id === '2'), 'offers: Revolut leaves the queue again'); }
/* translations of articles: written in one language, translated into the other five */
{ sql.prepare("INSERT INTO items (kind, id, data) VALUES ('article', 'kak-otkryt-schet', ?1)").run(JSON.stringify({ slug: 'kak-otkryt-schet', kind: 'blog', lang: 'ru', title: 'Как открыть счёт за границей', lead: 'Коротко о главном.', body: '## Шаг 1\n\nВыберите банк.', tag: 'Banking' }));
  let aq = await tool('get_article_translation_queue', { slug: 'kak-otkryt-schet' }); const it = (aq.data || []).find(x => x.slug === 'kak-otkryt-schet');
  ok(it && it.written_in === 'ru' && it.missing.join() === 'en,es,fr,ar,zh', 'articles: an article written in Russian needs en, es, fr, ar, zh');
  r = await tool('translate_article', { slug: 'kak-otkryt-schet', lang: 'ru', title: 'x' }); ok(r.err, 'articles: the original language is refused');
  r = await tool('translate_article', { slug: 'kak-otkryt-schet', lang: 'en', title: 'How to open an account abroad', lead: 'The essentials.', body: '## Step 1\n\nChoose a bank.' }); ok(!r.err, 'articles: English translation saved');
  aq = await tool('get_article_translation_queue', { slug: 'kak-otkryt-schet' }); ok((aq.data || []).find(x => x.slug === 'kak-otkryt-schet').missing.join() === 'es,fr,ar,zh', 'articles: only the remaining languages stay in the queue'); }

// News import (cron) and Claude's add_news, against a local SQLite that behaves like D1.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async l => { sql.exec('BEGIN'); try { l.forEach(s => s._exec()); sql.exec('COMMIT'); } catch(e){ sql.exec('ROLLBACK'); throw e; } return []; } };
const RSS = `<?xml version="1.0"?><rss><channel><item><title>SEC Charges Firm With Misleading Investors</title><link>https://www.sec.gov/newsroom/press-releases/2026-150</link><pubDate>Tue, 01 Dec 2026 14:00:00 GMT</pubDate><description><![CDATA[<p>The Securities and Exchange Commission today charged a firm &amp; its CEO.</p>]]></description></item><item><title>Statement on market structure</title><link>https://www.sec.gov/newsroom/speeches-statements/x</link><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate><description>Short statement text.</description></item></channel></rss>`;
const ATOM = `<feed><entry><title>ECB publishes supervisory banking statistics</title><link href="https://www.ecb.europa.eu/press/pr/date/2026/html/x.en.html"/><updated>2026-12-01T10:00:00Z</updated><summary>ECB publishes data on significant institutions.</summary></entry></feed>`;
let hooks = 0;
globalThis.fetch = async (u) => { u = String(u); if (u.startsWith('https://hook')){ hooks++; return new Response('ok'); } if (u.includes('sec.gov')) return new Response(RSS); if (u.includes('cftc')) return new Response(ATOM); return new Response('', { status: 404 }); };
const env = { DB, CRON_TOKEN: 'c', DEPLOY_HOOK_URL: 'https://hook', AGENT_KEY: 'k' };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const C = await import('../functions/api/cron/news.js'), M = await import('../functions/mcp/[key].js'), { parseFeed } = await import('../functions/_news.js');
ok(parseFeed(RSS).length === 2 && parseFeed(RSS)[0].desc.includes('firm & its CEO'), 'RSS parsed, HTML and entities cleaned');
ok(parseFeed(ATOM)[0].link.startsWith('https://www.ecb'), 'Atom parsed');
ok((await C.onRequestPost({ request: new Request('https://x/api/cron/news', { method: 'POST' }), env })).status === 401, 'cron endpoint needs the token');
const r1 = await (await C.onRequestPost({ request: new Request('https://x/api/cron/news', { method: 'POST', headers: { authorization: 'Bearer c' } }), env })).json();
ok(r1.imported === 3 && r1.published && hooks === 1, `first run imported ${r1.imported} items from ${r1.sources} and started a rebuild`);
const r2 = await (await C.onRequestPost({ request: new Request('https://x/api/cron/news', { method: 'POST', headers: { authorization: 'Bearer c' } }), env })).json();
ok(r2.sources.join() !== r1.sources.join(), 'next run takes the next sources (round robin)');
const r3 = await (await C.onRequestPost({ request: new Request('https://x/api/cron/news', { method: 'POST', headers: { authorization: 'Bearer c' } }), env })).json();
const all = sql.prepare("SELECT data FROM items WHERE kind='article'").all().map(r => JSON.parse(r.data));
ok(all.length === 3, 'no duplicates after the feeds come round again');
const sec = all.find(a => a.source === 'sec');
ok(sec.official && sec.sourceUrl.includes('sec.gov') && sec.lead.includes('charged a firm'), 'U.S. government news: full text, Official, link to the original');
ok(hooks === 1, 'no second rebuild within 3 hours');
const call = async (name, args) => (await (await M.onRequest({ request: new Request('https://x/mcp/k', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env, params: { key: 'k' } })).json()).result;
let r = await call('add_news', { title: 'EU banks report higher capital ratios', lead: 'x', body: 'short', sources: ['https://www.ecb.europa.eu/a', 'https://www.eba.europa.eu/b'] });
ok(r.isError, 'too-short news is refused');
r = await call('add_news', { title: 'EU banks report higher capital ratios', lead: 'Capital ratios rose again.', body: Array(90).fill('word').join(' '), sources: ['https://www.ecb.europa.eu/a'] });
ok(r.isError, 'news with one source is refused');
r = await call('add_news', { title: 'EU banks report higher capital ratios', lead: 'Capital ratios rose again.', body: Array(90).fill('word').join(' '), sources: ['https://www.ecb.europa.eu/a', 'https://www.eba.europa.eu/b'], tag: 'Banking' });
ok(!r.isError && JSON.parse(r.content[0].text).url.startsWith('/en/news/'), 'original news by Claude saved as Finyway Editorial');
/* level 1 + level 4: official text + Claude's analysis */
const inbox = JSON.parse((await call('get_news_inbox', { limit: 5 })).content[0].text);
ok(inbox.length === 3 && inbox[0].official_text, 'inbox lists imported official news waiting for analysis');
r = await call('comment_news', { slug: inbox[0].slug, comment: 'too short', takeaways: ['x'] });
ok(r.isError, 'short analysis refused');
r = await call('comment_news', { slug: inbox[0].slug, comment: inbox[0].official_text + ' ' + Array(70).fill('word').join(' '), takeaways: ['x'] });
ok(r.isError, 'analysis that repeats the official text refused');
r = await call('comment_news', { slug: inbox[0].slug, comment: Array(70).fill('analysis').join(' '), takeaways: ['Customers are not affected'], companies: ['Revolut UK'] });
const done = JSON.parse(sql.prepare("SELECT data FROM items WHERE kind='article' AND id=?").get(inbox[0].slug).data);
ok(!r.isError && done.needsComment === false && done.takeaways.length === 1, 'analysis saved; the item leaves the inbox');
ok(JSON.parse((await call('get_news_inbox', {})).content[0].text).length === 2, 'inbox shrinks');

/* scheduled blog posts: when one becomes due, the cron starts a rebuild at once (no 3-hour wait) */
{ const run = async () => (await C.onRequestPost({ request: new Request('https://x/api/cron/news', { method: 'POST', headers: { authorization: 'Bearer c' } }), env })).json();
  const due = { slug: 'leo-sched', kind: 'blog', title: 'Scheduled', author: 'Leo Taylor', publishAt: new Date(Date.now() + 1500).toISOString() };
  sql.prepare("INSERT INTO items (kind, id, data) VALUES ('article', ?1, ?2)").run(due.slug, JSON.stringify(due));
  const before = hooks; let r = await run(); ok(!r.scheduled && hooks === before, 'a post scheduled for later does not trigger a rebuild yet');
  await new Promise(res => setTimeout(res, 1700));
  sql.prepare("UPDATE agent_meta SET value = ?1 WHERE key = 'sched_last'").run(new Date(Date.now() - 3601e3 + 1600).toISOString());
  r = await run(); ok(!r.scheduled && hooks === before, 'the check runs at most once an hour');
  sql.prepare("UPDATE agent_meta SET value = ?1 WHERE key = 'sched_last'").run(new Date(Date.now() - 3601e3).toISOString());
  r = await run(); ok(r.scheduled === 1 && hooks === before + 1, 'when its time comes, the cron rebuilds the site so the post appears');
  r = await run(); ok(!r.scheduled && hooks === before + 1, 'the same post does not trigger a second rebuild'); }

// Blog article views. POST {slug}: one view per visitor per article per day (visitor = a salted hash of IP + browser, no IP is stored); bots are not counted.
// GET: {slug: views} for every article, cached for five minutes; the site adds them to articles and authors (Top 10 authors, author pages).
import { json } from '../_auth.js';
const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|httpclient/i;
const ensure = env => env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS article_views (slug TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS view_hits (slug TEXT NOT NULL, vid TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (slug, vid, day))')]);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export async function onRequestPost({ request, env }){
  const b = await request.json().catch(() => ({})), slug = String(b.slug || '');
  if (!/^[a-z0-9-]{3,160}$/.test(slug)) return json({ error: 'Bad article' }, 400);
  const ua = request.headers.get('user-agent') || '';
  if (!ua || BOTS.test(ua)) return json({ ok: true, counted: false });
  await ensure(env);
  if (!(await env.DB.prepare("SELECT 1 FROM items WHERE kind = 'article' AND (id = ?1 OR json_extract(data, '$.slug') = ?1)").bind(slug).first())) return json({ error: 'Not found' }, 404);
  const day = new Date().toISOString().slice(0, 10);
  const vid = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([request.headers.get('cf-connecting-ip') || '', ua, day, env.STATE_TOKEN || 'finyway'].join('|')))).slice(0, 20);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO view_hits (slug, vid, day) VALUES (?1, ?2, ?3)').bind(slug, vid, day).run();
  const counted = (r.meta ? r.meta.changes : r.changes) > 0;
  if (counted) await env.DB.prepare('INSERT INTO article_views (slug, views) VALUES (?1, 1) ON CONFLICT(slug) DO UPDATE SET views = views + 1').bind(slug).run();
  if (Math.random() < .02) await env.DB.prepare("DELETE FROM view_hits WHERE day < date('now', '-2 day')").run();
  return json({ ok: true, counted });
}

export async function onRequestGet({ env }){
  await ensure(env);
  const rows = (await env.DB.prepare('SELECT slug, views FROM article_views').all()).results;
  return new Response(JSON.stringify(Object.fromEntries(rows.map(r => [r.slug, r.views]))), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
}

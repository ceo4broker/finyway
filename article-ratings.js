// Reader ratings of blog articles (1–5 stars). POST {slug, stars}: one vote per visitor per article
// (visitor = a salted hash of IP + browser, no IP is stored); voting again replaces the earlier vote. Bots are not counted.
// GET: {slug: [average, votes]} for every rated article, cached for five minutes; the site shows them on articles
// and turns them into each author's rating (Top 10 authors, author pages).
import { json } from '../_auth.js';
import { articleExists } from '../_articles.js';
const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|httpclient/i;
const ensure = env => env.DB.prepare('CREATE TABLE IF NOT EXISTS article_votes (slug TEXT NOT NULL, vid TEXT NOT NULL, stars INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (slug, vid))').run();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export async function onRequestPost({ request, env }){
  const b = await request.json().catch(() => ({})), slug = String(b.slug || ''), stars = Math.round(+b.stars);
  if (!/^[a-z0-9-]{3,160}$/.test(slug) || !(stars >= 1 && stars <= 5)) return json({ error: 'Bad rating' }, 400);
  const ua = request.headers.get('user-agent') || '';
  if (!ua || BOTS.test(ua)) return json({ ok: true, counted: false });
  await ensure(env);
  if (!(await articleExists(env, request, slug))) return json({ error: 'Not found' }, 404);
  const vid = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([request.headers.get('cf-connecting-ip') || '', ua, 'rate', env.STATE_TOKEN || 'finyway'].join('|')))).slice(0, 20);
  await env.DB.prepare('INSERT INTO article_votes (slug, vid, stars, day) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(slug, vid) DO UPDATE SET stars = ?3, day = ?4')
    .bind(slug, vid, stars, new Date().toISOString().slice(0, 10)).run();
  const r = await env.DB.prepare('SELECT AVG(stars) AS avg, COUNT(*) AS n FROM article_votes WHERE slug = ?1').bind(slug).first();
  return json({ ok: true, avg: r ? Math.round(r.avg * 100) / 100 : stars, votes: r ? r.n : 1 });
}

export async function onRequestGet({ env }){
  await ensure(env);
  const rows = (await env.DB.prepare('SELECT slug, AVG(stars) AS avg, COUNT(*) AS n FROM article_votes GROUP BY slug').all()).results;
  return new Response(JSON.stringify(Object.fromEntries(rows.map(r => [r.slug, [Math.round(r.avg * 100) / 100, r.n]]))), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
}

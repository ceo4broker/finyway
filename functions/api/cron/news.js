import { safeEq } from '../../_lib.js';
// Called by the cron Worker once an hour: imports 2 official feeds per run (round robin), publishes at most every 3 hours.
import { DEFAULT_SOURCES, parseFeed, toArticle } from '../../_news.js';
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
export async function onRequestPost({ request, env }){
  if (!env.CRON_TOKEN || !safeEq(request.headers.get('authorization'), `Bearer ${env.CRON_TOKEN}`)) return json({ error: 'Unauthorized' }, 401);
  const db = env.DB, meta = async k => ((await db.prepare('SELECT value FROM agent_meta WHERE key = ?1').bind(k).first()) || {}).value;
  const setMeta = (k, v) => db.prepare('INSERT INTO agent_meta (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v));
  /* scheduled articles (publishAt): when one becomes due, rebuild the site so it appears */
  let scheduled = 0;
  try {
    const since = Date.parse((await meta('sched_last')) || '') || 0, now = Date.now();
    if (since && now - since < 3600e3) throw 0;   /* scheduled posts are checked once an hour */
    scheduled = (await db.prepare("SELECT data FROM items WHERE kind = 'article' AND data LIKE '%publishAt%'").all()).results.map(r => JSON.parse(r.data)).filter(a => { const t = Date.parse(a.publishAt); return t > since && t <= now && !['draft', 'author'].includes(a.status); }).length;
    await setMeta('sched_last', new Date(now).toISOString()).run();
    if (scheduled && since && env.DEPLOY_HOOK_URL){ await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' }); await db.batch([setMeta('news_last_publish', new Date().toISOString()), setMeta('news_dirty', 0), db.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind('Scheduler', `Published ${scheduled} scheduled article(s)`)]); }
  } catch (e) {}
  const row = await db.prepare("SELECT data FROM sections WHERE name = 'sources'").first();
  const sources = row ? JSON.parse(row.data) : DEFAULT_SOURCES;
  const keys = Object.keys(sources).filter(k => sources[k].feed && !sources[k].paused);
  if (!keys.length) return json({ ok: true, imported: 0, scheduled });
  const start = (+(await meta('news_cursor')) || 0) % keys.length, batch = [keys[start], keys[(start + 1) % keys.length]].filter((k, i, a) => a.indexOf(k) === i);
  let imported = 0; const stmts = [setMeta('news_cursor', (start + batch.length) % keys.length)];
  for (const k of batch){
    try {
      const r = await fetch(sources[k].feed, { headers: { 'user-agent': 'FinywayNews/1.0 (+https://www.finyway.com; support@finyway.com)' } });
      if (!r.ok){ stmts.push(setMeta('feed_err_' + k, r.status)); continue; }
      for (const it of parseFeed(await r.text())){
        const a = toArticle(k, sources[k], it);
        const exists = await db.prepare("SELECT 1 FROM items WHERE kind = 'article' AND id = ?1").bind(a.slug).first();
        if (exists) continue;
        stmts.push(db.prepare("INSERT INTO items (kind, id, data) VALUES ('article', ?1, ?2)").bind(a.slug, JSON.stringify(a))); imported++;
      }
    } catch (e) { stmts.push(setMeta('feed_err_' + k, 'fetch failed')); }
  }
  if (imported) stmts.push(setMeta('news_dirty', 1), db.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind('News import', `Imported ${imported} news from ${batch.join(', ')}`));
  await db.batch(stmts);
  let published = false;
  if ((await meta('news_dirty')) === '1' && env.DEPLOY_HOOK_URL){
    const last = await meta('news_last_publish');
    if (!last || Date.now() - Date.parse(last) > 3 * 3600 * 1000){ await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' }); await db.batch([setMeta('news_last_publish', new Date().toISOString()), setMeta('news_dirty', 0)]); published = true; }
  }
  return json({ ok: true, sources: batch, imported, published, scheduled });
}

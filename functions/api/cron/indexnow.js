import { safeEq } from '../../_lib.js';
// Tells Bing, Yandex and other IndexNow engines about pages changed in the last hour (free, no account).
// The key file /<INDEXNOW_KEY>.txt is written by the build. Google does not use IndexNow; it reads the sitemaps.
import { notifyFollowers } from '../follow.js';
import { buildDigest, draftCampaign } from '../../_digest.js';
import { refreshMarkets } from '../../_markets.js';
import { refreshBestChange } from '../../_bestchange.js';
import { updateDictionaries } from '../../_dicts.js';
const PATH = { bank: id => `/en/bank-rating/${id}/overview`, exchange: id => `/en/crypto-exchanges/${id}/overview`, converter: id => `/en/converters-rating/${id}/overview`, article: (id, d) => d.kind === 'news' && d.id ? `/en/news/${d.id}` : `/en/${d.kind === 'blog' ? 'articles' : 'news'}/${id}` };
export async function onRequestPost({ request, env }){
  if (!env.CRON_TOKEN || !safeEq(request.headers.get('authorization'), `Bearer ${env.CRON_TOKEN}`)) return new Response('Unauthorized', { status: 401 });
  const now = new Date(), week = now.toISOString().slice(0, 10);
  /* follow changes: urgent alerts every run; the weekly email on Monday 08:00 UTC (once) */
  let digest = false;
  if (now.getUTCDay() === 1 && now.getUTCHours() === 8){ const d = await env.DB.prepare("SELECT value FROM agent_meta WHERE key = 'follow_digest_week'").first().catch(() => null);
    if (!d || d.value !== week){ digest = true; await env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('follow_digest_week', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(week).run().catch(() => {}); } }
  const out = { followers: await notifyFollowers(env, { digest }), indexnow: 0 };
  /* once a day (04:00 UTC run): data kept only as long as the Privacy policy says — clicks 24 months, expired sessions and login codes */
  if (now.getUTCHours() === 4){ try {
    await env.DB.prepare("DELETE FROM clicks WHERE created_at < datetime('now', '-24 months')").run();
    await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(Date.now()).run();
    await env.DB.prepare('DELETE FROM login_codes WHERE expires_at < ?1').bind(Date.now()).run();
    out.cleanup = true; } catch (e) { out.cleanup = { error: e.message }; } }
  try { out.markets = await refreshMarkets(env); } catch (e) { out.markets = { error: e.message }; }
  /* once a day (05:00 UTC run): exchange directions of swap services from BestChange */
  if (now.getUTCHours() === 5){ try { out.bestchange = await refreshBestChange(env); } catch (e) { out.bestchange = { error: e.message }; } }
  /* once a month: new ISO currencies and top-100 coins go into the dictionaries */
  if (now.getUTCDate() === 1 && now.getUTCHours() === 3){ const m = week.slice(0, 7), done = await env.DB.prepare("SELECT value FROM agent_meta WHERE key = 'dict_month'").first().catch(() => null);
    if (!done || done.value !== m){ try { out.dictionaries = await updateDictionaries(env); } catch (e) { out.dictionaries = { error: e.message }; } await env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dict_month', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(m).run(); } }
  if (now.getUTCDay() === 1 && now.getUTCHours() === 7){
    const done = await env.DB.prepare("SELECT value FROM agent_meta WHERE key = 'digest_week'").first();
    if (!done || done.value !== week){ out.digest = await draftCampaign(env, await buildDigest(env)); await env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('digest_week', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(week).run(); }
  }
  if (env.INDEXNOW_KEY){
    const site = env.SITE_URL || 'https://www.finyway.com', host = new URL(site).host;
    const rows = (await env.DB.prepare("SELECT kind, id, data FROM items WHERE kind IN ('bank','exchange','converter','article') AND updated_at > datetime('now', '-75 minutes') LIMIT 500").all()).results;
    const urlList = rows.map(r => site + PATH[r.kind](r.id, JSON.parse(r.data)));
    if (urlList.length){ const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host, key: env.INDEXNOW_KEY, keyLocation: `${site}/${env.INDEXNOW_KEY}.txt`, urlList }) }); out.indexnow = r.ok || r.status === 202 ? urlList.length : -r.status; }
  }
  return new Response(JSON.stringify({ ok: true, ...out }), { headers: { 'content-type': 'application/json' } });
}

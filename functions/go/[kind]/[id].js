// /go/{bank|exchange|converter}/{id}[?to=open] → partner link (sign-up link for ?to=open, else the home-page one) or the website, with click logging. The partner link never appears in page HTML.
import { networkOf, withSubId, subIdValue, newClickId, langOf } from '../../_subid.js';
const KINDS = { bank: 'bank', exchange: 'exchange', converter: 'converter' };
const cols = new WeakSet();
async function ensureCols(db){ if (cols.has(db)) return; const tryRun = async q => { try { await db.prepare(q).run(); } catch (e) {} };
  for (const c of ['click_id TEXT', 'lang TEXT', 'channel TEXT', 'network TEXT']) await tryRun('ALTER TABLE clicks ADD COLUMN ' + c);
  await tryRun('CREATE INDEX IF NOT EXISTS idx_clicks_click ON clicks(click_id)'); cols.add(db); }
export async function onRequestGet({ params, request, env }){
  const kind = KINDS[params.kind]; if (!kind) return new Response('Not found', { status: 404 });
  const row = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(kind, String(params.id)).first();
  if (!row) return new Response('Not found', { status: 404 });
  const it = JSON.parse(row.data);
  let detail = {}; if (kind === 'bank'){ const d = await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = ?1").bind(String(params.id)).first(); if (d) detail = JSON.parse(d.data); }
  const toOpen = new URL(request.url).searchParams.get('to') === 'open';
  /* account-opening buttons: the sign-up partner link first, then the home-page partner link */
  let partner = (toOpen && (detail.partnerOpen || it.partnerOpen)) || detail.partner || it.partner || '';
  const g = new URL(request.url).searchParams.get('g');
  if (g !== null){ const ex = await env.DB.prepare("SELECT data FROM sections WHERE name = 'extra'").first(); const key = { bank: 'bank', exchange: 'exchanges', converter: 'converters' }[kind];
    const gift = ex && ((JSON.parse(ex.data)[key] || {})[String(params.id)] || {}).gifts; const link = gift && gift[+g] && gift[+g][4]; if (link && /^https?:\/\//.test(link)) partner = link; }
  const pn = new URL(request.url).searchParams.get('p');
  if (pn !== null && kind === 'bank'){ const ex = await env.DB.prepare("SELECT data FROM sections WHERE name = 'extra'").first(); const pr = ex && ((JSON.parse(ex.data).bank || {})[String(params.id)] || {}).bprod; const link = pr && pr[+pn] && pr[+pn][10]; if (link && /^https?:\/\//.test(link)) partner = link; }
  /* countries where crypto partner links are switched off (admin → Partnerships): exchanges and swap services go to the plain website */
  let geoOff = false;
  if (partner && kind !== 'bank'){ const cc = request.cf && request.cf.country; if (cc){ const ap = await env.DB.prepare("SELECT data FROM sections WHERE name = 'affp'").first().catch(() => null);
    try { geoOff = ((JSON.parse(ap ? ap.data : '{}')._rules || {}).cryptoBlock || []).includes(String(cc).toUpperCase()); } catch (e) {} } }
  if (geoOff) partner = '';
  let url = partner || detail.website || it.site || '';
  if (!/^https?:\/\//.test(url)) return new Response('Not found', { status: 404 });
  const q = new URL(request.url).searchParams, ref = request.headers.get('referer') || '';
  const place = (q.get('src') || '').replace(/[^\w-]/g, '').slice(0, 30) || null;
  const channel = (q.get('ch') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || null, lang = langOf(ref), clickId = newClickId();
  /* partner links get the sub-ID label in the place their network expects (Internal → Affiliate network / Sub-ID parameter) */
  const aff = (kind === 'bank' ? detail.aff : it.aff) || {}, net = partner ? networkOf(partner, aff.network) : null;
  if (partner && (net || aff.subParam)) url = withSubId(url, net || 'direct', subIdValue({ place, lang, channel, clickId }), aff.subParam);
  await ensureCols(env.DB);
  const log = env.DB.prepare('INSERT INTO clicks (kind, item_id, partner, country, referrer, place, click_id, lang, channel, network) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)')
    .bind(kind, String(params.id), partner ? 1 : 0, request.cf && request.cf.country || null, ref.slice(0, 300), place, clickId, lang, channel, geoOff ? 'geo-off' : net).run();
  if (typeof waitUntil === 'function') waitUntil(log); else await log;
  return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer-when-downgrade' } });
}

// Click statistics for partner links: last 30 days by company, or ?by=place|channel|lang|network; ?click=<sub-ID or click id> finds one click
// (to match a conversion from an affiliate network report). Roles with access to internal data only.
import { json, adminRole, allowed } from '../../_lib.js';
const BY = { place: 'place', channel: 'channel', lang: 'lang', network: 'network' };
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (!allowed(who, 'internal')) return json({ error: 'Forbidden' }, 403);
  const q = new URL(request.url).searchParams, by = BY[q.get('by')], click = String(q.get('click') || '').trim().toLowerCase();
  if (click){ const id = click.split('_').pop().replace(/[^a-z0-9]/g, '');
    const r = await env.DB.prepare('SELECT kind, item_id, place, lang, channel, network, country, referrer, created_at FROM clicks WHERE click_id = ?1').bind(id).first().catch(() => null);
    return r ? json(r) : json({ error: 'No click with this ID' }, 404); }
  if (by){ const rows = (await env.DB.prepare(`SELECT COALESCE(${by}, 'unknown') AS ${by === 'place' ? 'place' : 'value'}, COUNT(*) AS clicks, SUM(partner) AS partner_clicks FROM clicks WHERE created_at >= datetime('now', '-30 days') GROUP BY ${by} ORDER BY clicks DESC`).all().catch(() => ({ results: [] }))).results;
    return json(rows); }
  const rows = (await env.DB.prepare("SELECT kind, item_id, COUNT(*) AS clicks, SUM(partner) AS partner_clicks FROM clicks WHERE created_at >= datetime('now', '-30 days') GROUP BY kind, item_id ORDER BY clicks DESC LIMIT 500").all()).results;
  return json(rows);
}

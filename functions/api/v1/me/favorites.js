// Saved companies, synced between phones (and later the website). GET; POST {kind, id}; DELETE ?kind=&id=
import { json } from '../../../_auth.js';
import { err, body, requireUser, KINDS } from '../../../_app.js';
const ok = (k, id) => KINDS[k] && /^[\w-]{1,40}$/.test(String(id || ''));
export async function onRequestGet({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const rows = (await env.DB.prepare('SELECT kind, item_id, created_at FROM favorites WHERE user_id = ?1 ORDER BY created_at DESC').bind(u.id).all()).results;
  return json({ items: rows.map(r => ({ kind: r.kind, id: /^\d+$/.test(r.item_id) ? +r.item_id : r.item_id, addedAt: r.created_at })) });
}
export async function onRequestPost({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const b = await body(request); if (!ok(b.kind, b.id)) return err(400, 'invalid', 'kind must be bank, exchange or converter');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?1').bind(u.id).first(); if (n.n >= 500) return err(400, 'limit', 'Too many saved companies');
  await env.DB.prepare('INSERT OR IGNORE INTO favorites (user_id, kind, item_id) VALUES (?1, ?2, ?3)').bind(u.id, b.kind, String(b.id)).run();
  return json({ ok: true });
}
export async function onRequestDelete({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const q = new URL(request.url).searchParams; if (!ok(q.get('kind'), q.get('id'))) return err(400, 'invalid', 'kind and id are required');
  await env.DB.prepare('DELETE FROM favorites WHERE user_id = ?1 AND kind = ?2 AND item_id = ?3').bind(u.id, q.get('kind'), q.get('id')).run();
  return json({ ok: true });
}

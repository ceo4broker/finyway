// A company account sends changes to its own profile; they wait for editorial review.
import { json, adminRole } from '../../_lib.js';
const KIND = { bank: 'bank', exchanges: 'exchange', converters: 'converter' };
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (who.role !== 'Company') return json({ error: 'Only company accounts send proposals' }, 403);
  const b = await request.json().catch(() => null), kind = b && KIND[b.kind];
  if (!kind || !b.id || !b.after) return json({ error: 'Bad request' }, 400);
  if (!(who.companies || []).includes(`${kind}:${b.id}`)) return json({ error: 'Not your company' }, 403);
  const A = JSON.parse(b.after); if (!A.it || String(A.it.id) !== String(b.id)) return json({ error: 'Bad payload' }, 400);
  /* companies cannot change internal data, rating, status or badges */
  const cur = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(kind, String(b.id)).first(); if (!cur) return json({ error: 'Not found' }, 404);
  const old = JSON.parse(cur.data); for (const k of ['partner', 'aff', 'notes', 'adj', 'adjReason', 'adjUntil', 'ratingBase', 'rating', 'status', 'source', 'verified']) A.it[k] = old[k];
  if (A.d){ const od = await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = ?1").bind(String(b.id)).first(); const o = od ? JSON.parse(od.data) : {}; for (const k of ['partner', 'aff']) A.d[k] = o[k]; }
  await env.DB.batch([env.DB.prepare('INSERT INTO proposals (kind, item_id, field, old_value, new_value, sources, evidence) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(kind, String(b.id), '★ Company update', cur.data, JSON.stringify({ it: A.it, d: A.d || null }), JSON.stringify([]), `Sent by ${who.email}`),
    env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, `Company proposed changes to ${kind} ${b.id}`)]);
  return json({ ok: true, status: 'waiting for review' });
}

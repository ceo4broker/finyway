// Saved comparisons ("Revolut vs N26 vs Wise"). GET; POST {kind, ids: [2–4 ids], name?}; DELETE ?id=
import { json } from '../../../_auth.js';
import { err, body, requireUser, KINDS } from '../../../_app.js';
export async function onRequestGet({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const rows = (await env.DB.prepare('SELECT id, kind, ids, name, created_at FROM comparisons WHERE user_id = ?1 ORDER BY id DESC').bind(u.id).all()).results;
  return json({ items: rows.map(r => ({ id: r.id, kind: r.kind, ids: JSON.parse(r.ids), name: r.name || null, createdAt: r.created_at })) });
}
export async function onRequestPost({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const b = await body(request), ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))].filter(x => /^[\w-]{1,40}$/.test(x)) : [];
  if (!KINDS[b.kind] || ids.length < 2 || ids.length > 4) return err(400, 'invalid', 'Choose 2 to 4 companies of one kind');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM comparisons WHERE user_id = ?1').bind(u.id).first(); if (n.n >= 100) return err(400, 'limit', 'Too many saved comparisons');
  const r = await env.DB.prepare('INSERT INTO comparisons (user_id, kind, ids, name) VALUES (?1, ?2, ?3, ?4) RETURNING id').bind(u.id, b.kind, JSON.stringify(ids.map(x => /^\d+$/.test(x) ? +x : x)), b.name ? String(b.name).slice(0, 80) : null).first();
  return json({ ok: true, id: r.id });
}
export async function onRequestDelete({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const id = +new URL(request.url).searchParams.get('id'); if (!id) return err(400, 'invalid', 'id is required');
  await env.DB.prepare('DELETE FROM comparisons WHERE id = ?1 AND user_id = ?2').bind(id, u.id).run();
  return json({ ok: true });
}

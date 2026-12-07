// "Follow changes" from the app: the same list as on the website (by email), with a choice of channel.
// GET; POST {kind, id, email?: true|false, push?: true|false, mode?: 'all'|'important'|'alerts'}; DELETE ?kind=&id=
import { json } from '../../../_auth.js';
import { err, body, requireUser, KINDS } from '../../../_app.js';
import { MODES, ensureTables, startFollow } from '../../../_changes.js';
export async function onRequestGet({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  await ensureTables(env);
  const rows = (await env.DB.prepare('SELECT kind, item_id, email_on, push_on, mode, created_at FROM follows WHERE email = ?1 ORDER BY id DESC').bind(u.email).all()).results;
  return json({ items: rows.map(r => ({ kind: r.kind, id: /^\d+$/.test(r.item_id) ? +r.item_id : r.item_id, email: !!r.email_on, push: !!r.push_on, mode: r.mode || 'important', since: r.created_at })) });
}
export async function onRequestPost({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const b = await body(request); if (!KINDS[b.kind] || !/^\d+$/.test(String(b.id || ''))) return err(400, 'invalid', 'kind and id are required');
  const item = await env.DB.prepare('SELECT 1 FROM items WHERE kind = ?1 AND id = ?2').bind(b.kind, String(b.id)).first(); if (!item) return err(404, 'not_found', 'Company not found');
  if (b.mode !== undefined && !MODES.includes(b.mode)) return err(400, 'invalid', 'mode must be all, important or alerts');
  await ensureTables(env);
  const emailOn = b.email === undefined ? 0 : (b.email ? 1 : 0), pushOn = b.push === undefined ? 1 : (b.push ? 1 : 0), mode = b.mode || 'important';
  const had = await env.DB.prepare('SELECT 1 FROM follows WHERE email = ?1 AND kind = ?2 AND item_id = ?3').bind(u.email, b.kind, String(b.id)).first();
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare(`INSERT INTO follows (email, kind, item_id, token, last_sent, email_on, push_on, mode) VALUES (?1, ?2, ?3, ?4, datetime('now'), ?5, ?6, ?7)
    ON CONFLICT(email, kind, item_id) DO UPDATE SET email_on = ?5, push_on = ?6${b.mode ? ', mode = ?7' : ''}`).bind(u.email, b.kind, String(b.id), token, emailOn, pushOn, mode).run();
  if (!had) await startFollow(env, u.email, b.kind, b.id);
  return json({ ok: true });
}
export async function onRequestDelete({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const q = new URL(request.url).searchParams; if (!KINDS[q.get('kind')]) return err(400, 'invalid', 'kind and id are required');
  await env.DB.prepare('DELETE FROM follows WHERE email = ?1 AND kind = ?2 AND item_id = ?3').bind(u.email, q.get('kind'), String(q.get('id'))).run();
  return json({ ok: true });
}

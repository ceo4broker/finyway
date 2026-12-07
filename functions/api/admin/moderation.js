// Admin → Reviews & comments: list everything (published, pending, hidden), publish / hide / edit / delete, ban site users.
import { json, adminRole, allowed, ensureBanColumn } from '../../_lib.js';
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  const company = who.role === 'Company';
  if (!allowed(who, 'moderate') && !company) return json({ error: 'Not allowed' }, 403);
  await ensureBanColumn(env);
  const q = sql => env.DB.prepare(sql).all().then(r => r.results).catch(() => []);
  if (company){ const own = new Set((who.companies || []).map(c => c.replace(/^exchange:/, 'exchanges-').replace(/^converter:/, 'converters-').replace(/^bank:/, 'bank-')));
    const rv = (await q("SELECT id, target, data, status, created_at FROM reviews WHERE status = 'published' ORDER BY id DESC LIMIT 2000")).filter(r => own.has(r.target));
    return json({ reviews: rv.map(r => ({ ...r, data: JSON.parse(r.data) })), comments: [], users: [] }); }
  const reviews = await q("SELECT id, target, data, status, created_at FROM reviews WHERE status != 'deleted' ORDER BY id DESC LIMIT 2000");
  const comments = await q("SELECT id, slug, data, status, created_at FROM comments WHERE status != 'deleted' ORDER BY id DESC LIMIT 2000");
  const users = await q(`SELECT u.id, u.email, u.name, u.kind, u.banned, u.created_at,
    (SELECT COUNT(*) FROM reviews r WHERE json_extract(r.data, '$.user_id') = u.id AND r.status != 'deleted') AS reviews,
    (SELECT COUNT(*) FROM comments c WHERE json_extract(c.data, '$.user_id') = u.id AND c.status != 'deleted') AS comments
    FROM site_users u ORDER BY u.id DESC LIMIT 2000`);
  return json({ reviews: reviews.map(r => ({ ...r, data: JSON.parse(r.data) })), comments: comments.map(c => ({ ...c, data: JSON.parse(c.data) })), users });
}
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  const b = await request.json().catch(() => null); if (!b || !b.type || !b.id || !b.action) return json({ error: 'Invalid request' }, 400);
  /* official reply to a review: moderators reply as Finyway, a company account replies to reviews of its own profiles */
  if (b.type === 'review' && b.action === 'reply'){
    const row = await env.DB.prepare('SELECT id, target, data FROM reviews WHERE id = ?1').bind(b.id).first(); if (!row) return json({ error: 'Not found' }, 404);
    const [k, id] = row.target.split(/-(?=[^-]+$)/), kind = { bank: 'bank', exchanges: 'exchange', converters: 'converter' }[k] || k;
    const asCompany = who.role === 'Company' && (who.companies || []).includes(`${kind}:${id}`);
    if (!asCompany && !allowed(who, 'moderate')) return json({ error: 'Not allowed' }, 403);
    const data = JSON.parse(row.data), text = String(b.text || '').trim().slice(0, 2000);
    if (!text){ delete data.reply; } else { let name = 'Finyway'; if (asCompany){ const it = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(kind, id).first(); name = it ? JSON.parse(it.data).name : 'Company'; }
      data.reply = { by: asCompany ? 'company' : 'finyway', name, text, date: now(), author: who.email }; }
    await env.DB.batch([env.DB.prepare('UPDATE reviews SET data = ?1 WHERE id = ?2').bind(JSON.stringify(data), b.id), env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, `${text ? 'Replied to' : 'Removed the reply to'} review #${b.id}`), env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'")]);
    return json({ ok: true });
  }
  if (!allowed(who, 'moderate')) return json({ error: 'Not allowed' }, 403);
  const st = [], log = what => st.push(env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, what));
  if (b.type === 'review' || b.type === 'comment'){
    const table = b.type === 'review' ? 'reviews' : 'comments';
    const row = await env.DB.prepare(`SELECT id, data FROM ${table} WHERE id = ?1`).bind(b.id).first(); if (!row) return json({ error: 'Not found' }, 404);
    const data = { ...JSON.parse(row.data), moderator: who.email, moderated_at: now() };
    const status = { publish: 'published', hide: 'hidden', delete: 'deleted' }[b.action];
    if (b.action === 'edit'){ const text = String(b.text || '').trim().slice(0, 3000); if (!text) return json({ error: 'Empty text' }, 400); if (b.type === 'review') data.review = text; else data.text = text; data.edited = true;
      st.push(env.DB.prepare(`UPDATE ${table} SET data = ?1 WHERE id = ?2`).bind(JSON.stringify(data), b.id)); log(`Edited a ${b.type} #${b.id}`); }
    else if (status){ st.push(env.DB.prepare(`UPDATE ${table} SET status = ?1, data = ?2 WHERE id = ?3`).bind(status, JSON.stringify(data), b.id)); log(`${b.action[0].toUpperCase() + b.action.slice(1)} ${b.type} #${b.id}`); }
    else return json({ error: 'Unknown action' }, 400);
  } else if (b.type === 'user'){
    await ensureBanColumn(env);
    if (b.action !== 'ban' && b.action !== 'unban') return json({ error: 'Unknown action' }, 400);
    st.push(env.DB.prepare('UPDATE site_users SET banned = ?1 WHERE id = ?2').bind(b.action === 'ban' ? 1 : 0, b.id));
    if (b.action === 'ban' && b.hideContent){
      st.push(env.DB.prepare("UPDATE reviews SET status = 'hidden' WHERE json_extract(data, '$.user_id') = ?1 AND status = 'published'").bind(b.id));
      st.push(env.DB.prepare("UPDATE comments SET status = 'hidden' WHERE json_extract(data, '$.user_id') = ?1 AND status = 'published'").bind(b.id)); }
    log(`${b.action === 'ban' ? 'Banned' : 'Unbanned'} site user #${b.id}${b.hideContent ? ' and hid their posts' : ''}`);
  } else return json({ error: 'Unknown type' }, 400);
  st.push(env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"));
  await env.DB.batch(st);
  return json({ ok: true });
}

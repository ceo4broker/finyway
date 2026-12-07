// GET: who is signed in. PUT: update name / newsletter. DELETE: log out.
import { json, sha, currentUser, mailerliteAdd } from '../../_auth.js';
export async function onRequestGet({ request, env }){ const u = await currentUser(request, env); return u ? json(u) : json({ error: 'Not signed in' }, 401); }
export async function onRequestPut({ request, env }){
  const u = await currentUser(request, env); if (!u) return json({ error: 'Not signed in' }, 401);
  const b = await request.json().catch(() => ({})), name = String(b.name || u.name).trim().slice(0, 80) || u.name, nl = b.newsletter ? 1 : 0;
  await env.DB.prepare('UPDATE site_users SET name = ?1, newsletter = ?2 WHERE id = ?3').bind(name, nl, u.id).run();
  if (nl && !u.newsletter){ await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(u.email).run(); await mailerliteAdd(env, u.email, name); }
  return json({ ok: true });
}
export async function onRequestDelete({ request, env }){
  const m = (request.headers.get('cookie') || '').match(/fw_session=([a-f0-9]{64})/); if (m) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await sha(m[1])).run();
  return json({ ok: true }, 200, { 'set-cookie': 'fw_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' });
}

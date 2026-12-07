// Admin users and roles (Admin only). Remember to add the same emails to the Cloudflare Access policy.
import { json, adminRole, allowed, ROLE_CAN } from '../../_lib.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'users')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  return json((await env.DB.prepare('SELECT email, name, role, companies FROM users ORDER BY email').all()).results.map(u => ({ ...u, companies: u.companies ? JSON.parse(u.companies) : [] })));
}
export async function onRequestPut({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'users')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  const list = await request.json().catch(() => null);
  if (!Array.isArray(list) || list.some(u => !/^[^@\s]+@[^@\s]+$/.test(u.email || '') || !ROLE_CAN[u.role])) return json({ error: 'Invalid users list' }, 400);
  const stmts = [env.DB.prepare('DELETE FROM users')].concat(list.map(u => env.DB.prepare('INSERT INTO users (email, name, role, companies) VALUES (?1, ?2, ?3, ?4)').bind(u.email.toLowerCase(), u.name || '', u.role, JSON.stringify(u.companies || []))));
  stmts.push(env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, `Updated admin users (${list.length})`));
  await env.DB.batch(stmts);
  return json({ ok: true });
}

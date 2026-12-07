// Newsletter subscribers (Admin, Chief editor)
import { json, adminRole, allowed } from '../../_lib.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'subs')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  return json((await env.DB.prepare('SELECT email, created_at FROM subscribers ORDER BY created_at DESC').all()).results);
}

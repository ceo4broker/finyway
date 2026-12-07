import { json, adminRole, allowed } from '../../_lib.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'subs')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  return json((await env.DB.prepare('SELECT data, created_at FROM leads ORDER BY id DESC LIMIT 1000').all()).results.map(r => ({ ...JSON.parse(r.data), created_at: r.created_at })));
}

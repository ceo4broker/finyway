// Admin: which channels are connected, the queue/history, and writing a post by hand.
import { json, adminRole, allowed } from '../../_lib.js';
import { configured, enqueue } from '../../_social.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'content')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  const posts = (await env.DB.prepare('SELECT id, url, title, text, status, results, created_at, posted_at FROM social_posts ORDER BY id DESC LIMIT 100').all()).results;
  return json({ channels: configured(env), posts });
}
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'content')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  try { await enqueue(env, await request.json()); return json({ ok: true }); } catch (e) { return json({ error: e.message }, 400); }
}

// New comment on an article
import { json } from '../_lib.js';
import { currentUser } from '../_auth.js';
import { isBanned } from '../_lib.js';
export async function onRequestPost({ request, env }){
  const u = await currentUser(request, env); if (!u) return json({ error: 'Log in to comment' }, 401);
  if (await isBanned(env, u.id)) return json({ error: 'Your account is blocked. Contact support@finyway.com if you think this is a mistake.' }, 403);
  const b = await request.json().catch(() => null); if (b) b.name = u.name;
  if (!b || !/^[\w-]{1,120}$/.test(b.slug || '') || !b.text) return json({ error: 'Invalid comment' }, 400);
  await env.DB.prepare('INSERT INTO comments (slug, data) VALUES (?1, ?2)').bind(b.slug, JSON.stringify({ user_id: u.id, name: String(b.name).slice(0, 80), text: String(b.text).slice(0, 3000), date: new Date().toISOString().slice(0, 10) })).run();
  return json({ ok: true });
}

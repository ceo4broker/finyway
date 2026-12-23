// Requests from the For Companies page
import { json } from '../_lib.js';
import { rateLimit, ip } from '../_app.js';
export async function onRequestPost({ request, env }){
  const b = await request.json().catch(() => null);
  if (!b || !b.company || !b.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email || '')) return json({ error: 'Company, name and a valid email are required' }, 400);
  const clean = Object.fromEntries(['company', 'type', 'website', 'name', 'email', 'interest', 'message'].map(k => [k, String(b[k] || '').slice(0, k === 'message' ? 3000 : 200)]));
  /* at most 5 requests an hour from one address, so the form cannot be used to flood the leads table */
  if (!(await rateLimit(env, 'lead:' + ip(request), 5, 3600))) return json({ error: 'Too many requests. Try again in an hour.' }, 429);
  await env.DB.prepare('INSERT INTO leads (data) VALUES (?1)').bind(JSON.stringify(clean)).run();
  return json({ ok: true });
}

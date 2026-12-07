// Requests from the For Companies page
import { json } from '../_lib.js';
export async function onRequestPost({ request, env }){
  const b = await request.json().catch(() => null);
  if (!b || !b.company || !b.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email || '')) return json({ error: 'Company, name and a valid email are required' }, 400);
  const clean = Object.fromEntries(['company', 'type', 'website', 'name', 'email', 'interest', 'message'].map(k => [k, String(b[k] || '').slice(0, k === 'message' ? 3000 : 200)]));
  await env.DB.prepare('INSERT INTO leads (data) VALUES (?1)').bind(JSON.stringify(clean)).run();
  return json({ ok: true });
}

// Newsletter sign-up
import { json } from '../_lib.js';
import { turnstileOk, mailerliteAdd } from '../_auth.js';
export async function onRequestPost({ request, env }){
  const b = await request.json().catch(() => null), email = String(b && b.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Invalid email' }, 400);
  if (!(await turnstileOk(env, b && b.turnstile, request.headers.get('cf-connecting-ip')))) return json({ error: 'Please confirm you are not a robot' }, 400);
  await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(email).run();
  await mailerliteAdd(env, email);
  return json({ ok: true });
}

// Step 1: send a 6-digit code. Body: {email, name?, mode: 'login'|'signup'|'company', company?, resend?, turnstile}
import { json, sha, validEmail, turnstileOk, sendMail } from '../../_auth.js';
/* if the database is not set up yet (or fails), answer with a readable error instead of crashing */
export async function onRequestPost(ctx){
  try { return await handle(ctx); }
  catch (e){ console.error('auth', e && e.message); return json({ error: 'Sign-up and log-in are temporarily unavailable. Please try again later.', code: 'unavailable' }, 503); }
}
async function handle({ request, env }){
  const b = await request.json().catch(() => ({})), email = String(b.email || '').trim().toLowerCase();
  if (!validEmail(email)) return json({ error: 'Enter a valid email' }, 400);
  if (!b.resend && !(await turnstileOk(env, b.turnstile, request.headers.get('cf-connecting-ip')))) return json({ error: 'Please confirm you are not a robot' }, 400);
  const user = await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first();
  if (b.mode === 'login' && !user) return json({ error: 'No account with this email. Sign up instead.' }, 404);
  if (b.mode !== 'login' && user && !b.resend) return json({ error: 'This email is already registered. Log in instead.' }, 409);
  if (b.mode !== 'login' && !String(b.name || '').trim()) return json({ error: 'Enter your name' }, 400);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ?1 AND created_at > ?2').bind(email, Date.now() - 3600e3).first();
  if (recent.n >= 5) return json({ error: 'Too many codes. Try again in an hour.' }, 429);
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  await env.DB.batch([env.DB.prepare('DELETE FROM login_codes WHERE email = ?1').bind(email), env.DB.prepare('INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)').bind(email, await sha(email + ':' + code), Date.now() + 15 * 60e3, Date.now())]);
  const sent = await sendMail(env, { to: email, subject: `Your Finyway code: ${code}`, html: `<p>Your code to ${b.mode === 'login' ? 'log in to' : 'create your account on'} Finyway:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It is valid for 15 minutes. If you did not request it, ignore this email.</p>` }, b.resend ? 'resend' : 'brevo');
  if (!sent) return json({ error: 'Could not send the email. Try again.' }, 502);
  return json({ ok: true, via: sent });
}

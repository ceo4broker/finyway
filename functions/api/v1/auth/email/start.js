// POST /api/v1/auth/email/start {email} — sends a 6-digit code. One step for new and existing users (the app asks for a name afterwards if the account is new).
// No captcha in the app: limits per IP and per email instead.
import { sha, validEmail, sendMail } from '../../../../_auth.js';
import { err, body, rateLimit, ip } from '../../../../_app.js';
import { json } from '../../../../_auth.js';
export async function onRequestPost({ request, env }){
  const b = await body(request), email = String(b.email || '').trim().toLowerCase();
  if (!validEmail(email)) return err(400, 'invalid_email', 'Enter a valid email');
  if (!(await rateLimit(env, 'code-ip:' + ip(request), 10, 3600))) return err(429, 'rate_limited', 'Too many codes. Try again in an hour.');
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ?1 AND created_at > ?2').bind(email, Date.now() - 3600e3).first();
  if (recent && recent.n >= 5) return err(429, 'rate_limited', 'Too many codes. Try again in an hour.');
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  await env.DB.batch([env.DB.prepare('DELETE FROM login_codes WHERE email = ?1').bind(email), env.DB.prepare('INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)').bind(email, await sha(email + ':' + code), Date.now() + 15 * 60e3, Date.now())]);
  const exists = !!(await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first());
  const sent = await sendMail(env, { to: email, subject: `Your Finyway code: ${code}`, html: `<p>Your code to ${exists ? 'log in to' : 'create your account on'} Finyway:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It is valid for 15 minutes. If you did not request it, ignore this email.</p>` }, b.resend ? 'resend' : 'brevo');
  if (!sent) return err(502, 'mail_failed', 'Could not send the email. Try again.');
  return json({ ok: true, newAccount: !exists, expiresIn: 900 });
}

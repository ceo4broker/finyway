// POST /api/v1/auth/email/verify {email, code, name?, newsletter?} → {token, expiresAt, user, isNew}
import { json, sha, validEmail, mailerliteAdd } from '../../../../_auth.js';
import { err, body, createSession, loadUser, userJson } from '../../../../_app.js';
export async function onRequestPost({ request, env }){
  const b = await body(request), email = String(b.email || '').trim().toLowerCase(), code = String(b.code || '').trim();
  if (!validEmail(email) || !/^\d{6}$/.test(code)) return err(400, 'invalid_code', 'Enter the 6-digit code');
  const row = await env.DB.prepare('SELECT code_hash, expires_at, attempts FROM login_codes WHERE email = ?1').bind(email).first();
  if (!row || row.expires_at < Date.now()) return err(400, 'code_expired', 'The code has expired. Request a new one.');
  if (row.attempts >= 5) return err(429, 'too_many_attempts', 'Too many attempts. Request a new code.');
  if (row.code_hash !== await sha(email + ':' + code)){ await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?1').bind(email).run(); return err(400, 'wrong_code', 'Wrong code'); }
  let user = await env.DB.prepare('SELECT id, banned FROM site_users WHERE email = ?1').bind(email).first(), isNew = false;
  if (user && user.banned) return err(403, 'banned', 'This account is blocked.');
  if (!user){
    isNew = true;
    await env.DB.prepare('INSERT INTO site_users (email, name, kind, newsletter) VALUES (?1, ?2, ?3, ?4)').bind(email, String(b.name || email.split('@')[0]).trim().slice(0, 80) || email.split('@')[0], 'user', b.newsletter ? 1 : 0).run();
    user = await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first();
    if (b.newsletter){ await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(email).run(); await mailerliteAdd(env, email, b.name); }
  }
  await env.DB.prepare('DELETE FROM login_codes WHERE email = ?1').bind(email).run();
  const s = await createSession(env, user.id);
  return json({ ok: true, ...s, isNew, user: userJson(await loadUser(env, user.id)) });
}

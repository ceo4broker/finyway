// Step 2: check the code, create the account on sign-up, start a 30-day session.
import { json, sha, validEmail, mailerliteAdd } from '../../_auth.js';
/* if the database is not set up yet (or fails), answer with a readable error instead of crashing */
export async function onRequestPost(ctx){
  try { return await handle(ctx); }
  catch (e){ console.error('auth', e && e.message); return json({ error: 'Sign-up and log-in are temporarily unavailable. Please try again later.', code: 'unavailable' }, 503); }
}
async function handle({ request, env }){
  const b = await request.json().catch(() => ({})), email = String(b.email || '').trim().toLowerCase(), code = String(b.code || '').trim();
  if (!validEmail(email) || !/^\d{6}$/.test(code)) return json({ error: 'Enter the 6-digit code' }, 400);
  const row = await env.DB.prepare('SELECT code_hash, expires_at, attempts FROM login_codes WHERE email = ?1').bind(email).first();
  if (!row || row.expires_at < Date.now()) return json({ error: 'The code has expired. Request a new one.' }, 400);
  if (row.attempts >= 5) return json({ error: 'Too many attempts. Request a new code.' }, 429);
  if (row.code_hash !== await sha(email + ':' + code)){ await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?1').bind(email).run(); return json({ error: 'Wrong code' }, 400); }
  let user = await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first();
  if (!user){
    const kind = b.mode === 'company' ? 'company' : 'user';
    await env.DB.prepare('INSERT INTO site_users (email, name, kind, company, newsletter) VALUES (?1, ?2, ?3, ?4, ?5)').bind(email, String(b.name || email.split('@')[0]).slice(0, 80), kind, kind === 'company' ? String(b.company || '').slice(0, 120) : null, b.newsletter ? 1 : 0).run();
    user = await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first();
    if (kind === 'company') await env.DB.prepare('INSERT INTO leads (data) VALUES (?1)').bind(JSON.stringify({ company: b.company || '', name: b.name || '', email, interest: 'Claim and manage profile (account created)', type: 'Company account' })).run();
    if (b.newsletter){ await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(email).run(); await mailerliteAdd(env, email, b.name); }
  }
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
  await env.DB.batch([env.DB.prepare('DELETE FROM login_codes WHERE email = ?1').bind(email), env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)').bind(await sha(token), user.id, Date.now() + 30 * 864e5)]);
  const me = await env.DB.prepare('SELECT id, email, name, kind, company, newsletter, created_at FROM site_users WHERE id = ?1').bind(user.id).first();
  return json({ ok: true, user: me }, 200, { 'set-cookie': `fw_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}` });
}

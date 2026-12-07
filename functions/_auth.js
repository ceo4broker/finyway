// Site accounts: sign-in by a one-time email code (no passwords to store or leak; cheap enough for the free plan's CPU limit).
export const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e || '');
export async function turnstileOk(env, token, ip){
  if (!env.TURNSTILE_SECRET) return env.ALLOW_NO_TURNSTILE === '1';
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token || '', remoteip: ip || '' }) });
  return !!(await r.json()).success;
}
/* transactional email: Brevo first; "Resend the code" goes through Resend. Sender: MAIL_FROM (Brevo domain); RESEND_FROM if Resend uses another domain */
export async function sendMail(env, { to, subject, html }, via){
  const from = env.MAIL_FROM || 'Finyway <no-reply@finyway.com>', [, name = 'Finyway', email = from] = from.match(/^(.*?)\s*<(.+)>$/) || [];
  if (via !== 'resend' && env.BREVO_KEY){
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ sender: { name, email }, to: [{ email: to }], subject, htmlContent: html }) });
    if (r.ok) return 'brevo';
  }
  if (env.RESEND_KEY){
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.RESEND_FROM || from, to: [to], subject, html }) });
    if (r.ok) return 'resend';
  }
  return null;
}
/* the session comes from the website cookie or, for the mobile app, from "Authorization: Bearer <token>" — same sessions table */
export async function currentUser(request, env){
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)fw_session=([a-f0-9]{64})/) || (request.headers.get('authorization') || '').match(/^Bearer\s+([a-f0-9]{64})$/i); if (!m) return null;
  const s = await env.DB.prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?1').bind(await sha(m[1].toLowerCase())).first();
  if (!s || s.expires_at < Date.now()) return null;
  return env.DB.prepare('SELECT id, email, name, kind, company, newsletter, created_at FROM site_users WHERE id = ?1').bind(s.user_id).first();
}
/* newsletter list for blog digests */
export async function mailerliteAdd(env, email, name){
  if (!env.MAILERLITE_TOKEN) return false;
  const r = await fetch('https://connect.mailerlite.com/api/subscribers', { method: 'POST', headers: { authorization: `Bearer ${env.MAILERLITE_TOKEN}`, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ email, fields: name ? { name } : undefined, groups: env.MAILERLITE_GROUP ? [env.MAILERLITE_GROUP] : undefined }) });
  return r.ok;
}
